// Desktop-only projection. Never export the database or a general-purpose backup.
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { dataRoot } = require('../shared/src/assets')
const { default: db, stmts } = require('../shared/src/db')
const { MAX_LEVEL, totalXpForLevel } = require('../shared/src/services/level')

function createProgress({ deviceId, incoming }, send) {
  const catalog = name => JSON.parse(readFileSync(path.join(dataRoot, name + '.json'), 'utf8'))
  const items = new Map(catalog('item-catalog').map(i => [i.id, i.category]))
  const achievements = new Set(catalog('achievements').filter(a => a.category !== 'social').map(a => a.id))
  const skills = new Map(catalog('skill-tree').branches.filter(b => b.id !== 'social')
    .flatMap(b => b.skills.map(s => [s.id, s.max_level])))
  const claimed = db.prepare('SELECT 1 FROM user_quests WHERE user_id=? AND (completed=1 OR reward_claimed=1) LIMIT 1')
  const inventory = db.prepare('SELECT item_id, quantity FROM user_items WHERE user_id=? AND quantity>0 ORDER BY item_id')
  const putItem = db.prepare(`INSERT INTO user_items(user_id,item_id,quantity,obtained_at) VALUES (?,?,?,?)
    ON CONFLICT(user_id,item_id) DO UPDATE SET quantity=excluded.quantity`)
  const removeItem = db.prepare('DELETE FROM user_items WHERE user_id=? AND item_id=?')
  const clearOutfit = db.prepare('DELETE FROM user_equipped WHERE user_id=?')
  const count = n => Number.isSafeInteger(n) && n > 0
  const restore = db.transaction((user_id, p) => {
    if (![p.items, p.equipped, p.skills].every(value => value && typeof value === 'object' && !Array.isArray(value))
        || !Array.isArray(p.achievements)) throw Error('save format')
    const now = Math.floor(Date.now() / 1000)
    // The Steam-selected snapshot owns inventory quantities, including crafting costs.
    for (const [id, n] of Object.entries(p.items)) {
      if (!items.has(id) || !count(n)) throw Error('inventory')
      putItem.run(user_id, id, n, now)
    }
    for (const { item_id } of inventory.all(user_id)) {
      if (items.has(item_id) && !Object.hasOwn(p.items, item_id)) removeItem.run(user_id, item_id)
    }
    clearOutfit.run(user_id)
    for (const [slot, item_id] of Object.entries(p.equipped)) {
      if (!p.items[item_id] || items.get(item_id) !== slot) throw Error('outfit')
      stmts.equipItem.run({ user_id, slot, item_id })
    }
    for (const achievement_id of p.achievements) {
      if (!achievements.has(achievement_id)) throw Error('achievement')
      stmts.unlockAchievement.run({ user_id, achievement_id, unlocked_at: now })
    }
    if (!count(p.level) || p.level > MAX_LEVEL) throw Error('level')
    const local = stmts.getUserLevel.get({ user_id })
    if (p.level >= local.level) {
      let points = p.level - 1
      for (const [id, rank] of Object.entries(p.skills)) {
        if (!skills.has(id) || !count(rank) || rank > skills.get(id)) throw Error('skill')
        points -= rank
      }
      if (points < 0) throw Error('skill points')
      for (const skill_id of skills.keys()) {
        stmts.upsertSkill.run({ user_id, skill_id, level: p.skills[skill_id] || 0 })
      }
      const experience = p.level === local.level ? local.experience : 0
      stmts.updateLevel.run({ user_id, level: p.level, experience,
        total_experience: totalXpForLevel(p.level) + experience, skill_points: points })
    }
  })

  let user_id
  let previous
  return (url, method, response) => {
    if (url === '/api/user/register') {
      const bound = stmts.getUserIdByDevice.get({ device_id: deviceId })
      if (bound?.user_id !== response.json().user.id) return
      user_id = bound.user_id
      if (incoming) {
        try { restore(user_id, incoming) }
        catch { send({ type: 'steam-save-error' }) }
        incoming = null
      }
    }
    if (!user_id || (method === 'GET' && !url.startsWith('/api/quests/active'))) return
    if (url === '/api/data/restore') { user_id = undefined; previous = undefined; return }
    const key = { user_id }
    const owned = Object.fromEntries(inventory.all(user_id).filter(i => items.has(i.item_id)).map(i => [i.item_id, i.quantity]))
    const equipped = Object.fromEntries(stmts.getEquipped.all(key).filter(i => owned[i.item_id] && items.get(i.item_id) === i.slot)
      .map(i => [i.slot, i.item_id]))
    const progress = {
      items: owned, equipped,
      level: stmts.getUserLevel.get(key).level,
      skills: Object.fromEntries(stmts.getUserSkills.all(key).filter(s => skills.has(s.skill_id) && s.level > 0)
        .map(s => [s.skill_id, s.level])),
      achievements: stmts.getUserAchievements.all(key).map(a => a.achievement_id).filter(id => achievements.has(id)).sort(),
    }
    const milestones = []
    if (Object.keys(owned).length) milestones.push('first-item')
    if (claimed.get(user_id)) milestones.push('first-quest')
    if (stmts.getEnergy.get(key)?.boxes_opened > 0) milestones.push('first-box')
    const next = JSON.stringify({ progress, milestones })
    if (next !== previous) {
      previous = next
      send({ type: 'steam-progress', progress, milestones })
    }
  }
}
module.exports = { createProgress }
