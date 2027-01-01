import type { FastifyInstance } from 'fastify'
import db, { stmts } from '../../shared/src/db'
import { getUserSkillEffect } from '../../shared/src/services/level'
import { trackDailyActivity } from '../../shared/src/services/quests'
import { resolveUserId, todayDateStr, triggerAchievementCheck } from '../../shared/src/routes/bongo'
import { broadcastToUser } from './ws/hub'

export async function socialRoutes(app: FastifyInstance) {
  // ── Friends: add by friend code ──
  app.post<{ Body: { user_id: string; friend_code: string } }>(
    '/api/friends/add',
    async (req, reply) => {
      const { user_id, friend_code } = req.body
      if (!user_id || !friend_code) {
        return reply.code(400).send({ error: 'user_id and friend_code required' })
      }

      const self = stmts.getUserById.get({ id: user_id }) as { friend_code: string } | undefined
      if (!self) return reply.code(404).send({ error: 'User not found' })
      if (self.friend_code === friend_code) {
        return reply.code(400).send({ error: 'Cannot add yourself' })
      }

      const target = stmts.getUserByFriendCode.get({ friend_code }) as { id: string } | undefined
      if (!target) return reply.code(404).send({ error: 'Friend code not found' })

      const already = stmts.isFriend.get({ user_id, friend_id: target.id })
      if (already) return reply.code(400).send({ error: 'Already friends' })

      const now = Math.floor(Date.now() / 1000)
      const tx = db.transaction(() => {
        stmts.addFriend.run({ user_id, friend_id: target.id, added_at: now })
        stmts.addFriend.run({ user_id: target.id, friend_id: user_id, added_at: now })
      })
      tx()

      triggerAchievementCheck(app, user_id)
      return { ok: true, friend_id: target.id }
    },
  )

  // ── Friends: list ──
  app.get('/api/friends/list', async (req, reply) => {
    const userId = resolveUserId(req)
    if (!userId) return reply.code(400).send({ error: 'user_id required' })

    const rows = stmts.getFriends.all({ user_id: userId }) as Array<{
      friend_id: string; added_at: number; display_name: string
      friend_code: string; cat_color: string; created_at: number
    }>

    const now = Math.floor(Date.now() / 1000)
    const ONLINE_THRESHOLD = 60

    const friends = rows.map(row => {
      const lastSeen = stmts.getLastSeenByUser.get({ user_id: row.friend_id }) as { last_seen: number | null } | undefined
      const online = lastSeen?.last_seen ? (now - lastSeen.last_seen) < ONLINE_THRESHOLD : false
      const equipped = stmts.getEquipped.all({ user_id: row.friend_id })
      return {
        id: row.friend_id,
        display_name: row.display_name,
        friend_code: row.friend_code,
        cat_color: row.cat_color,
        online,
        last_seen: lastSeen?.last_seen ?? null,
        equipped,
        added_at: row.added_at,
      }
    })

    return friends
  })

  // ── Friends: remove ──
  app.delete<{ Body: { user_id: string; friend_id: string } }>(
    '/api/friends/remove',
    async (req, reply) => {
      const { user_id, friend_id } = req.body
      if (!user_id || !friend_id) {
        return reply.code(400).send({ error: 'user_id and friend_id required' })
      }

      const tx = db.transaction(() => {
        stmts.removeFriend.run({ user_id, friend_id })
        stmts.removeFriend.run({ user_id: friend_id, friend_id: user_id })
      })
      tx()

      return { ok: true }
    },
  )

  // ── Friend's profile (public view) ──
  app.get('/api/friends/profile', async (req, reply) => {
    const friendId = (req.query as Record<string, string>).friend_id
    if (!friendId) return reply.code(400).send({ error: 'friend_id required' })

    const user = stmts.getUserById.get({ id: friendId }) as Record<string, unknown> | undefined
    if (!user) return reply.code(404).send({ error: 'User not found' })

    const equipped = stmts.getEquipped.all({ user_id: friendId })
    const energy = stmts.getEnergy.get({ user_id: friendId }) as { boxes_opened: number } | undefined
    const lastSeen = stmts.getLastSeenByUser.get({ user_id: friendId }) as { last_seen: number | null } | undefined
    const now = Math.floor(Date.now() / 1000)

    return {
      user,
      equipped,
      boxes_opened: energy?.boxes_opened ?? 0,
      online: lastSeen?.last_seen ? (now - lastSeen.last_seen) < 60 : false,
      last_seen: lastSeen?.last_seen ?? null,
    }
  })

  // ── Leaderboard API ──

  app.get('/api/leaderboard/daily', async (req, reply) => {
    const userId = resolveUserId(req)
    if (!userId) return reply.code(400).send({ error: 'user_id required' })
    const date = (req.query as Record<string, string>).date || todayDateStr()
    return stmts.getLeaderboardDaily.all({ user_id: userId, date })
  })

  app.get('/api/leaderboard/weekly', async (req, reply) => {
    const userId = resolveUserId(req)
    if (!userId) return reply.code(400).send({ error: 'user_id required' })

    const now = new Date()
    const dayOfWeek = now.getDay() || 7
    const monday = new Date(now)
    monday.setDate(now.getDate() - dayOfWeek + 1)
    const sunday = new Date(monday)
    sunday.setDate(monday.getDate() + 6)

    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

    return stmts.getLeaderboardWeekly.all({
      user_id: userId,
      start_date: fmt(monday),
      end_date: fmt(sunday),
    })
  })

  // ── Interactions API ──

  const BASE_FISH_LIMIT = 5
  const BASE_PET_LIMIT = 10

  app.post<{ Body: { from_user: string; to_user: string; type: string; item_id?: string } }>(
    '/api/interact',
    async (req, reply) => {
      const { from_user, to_user, type, item_id } = req.body
      if (!from_user || !to_user || !type) {
        return reply.code(400).send({ error: 'from_user, to_user and type required' })
      }
      if (!['fish', 'gift', 'pet'].includes(type)) {
        return reply.code(400).send({ error: 'Invalid interaction type' })
      }

      const areFriends = stmts.isFriend.get({ user_id: from_user, friend_id: to_user })
      if (!areFriends) return reply.code(400).send({ error: 'Not friends' })

      const date = todayDateStr()
      const limits = stmts.getDailyInteractionLimits.get({ user_id: from_user, date }) as
        { fish_count: number; pet_count: number } | undefined

      const interactBonus = getUserSkillEffect(from_user, 'interact_limit')
      const fishLimit = BASE_FISH_LIMIT + interactBonus
      const petLimit = BASE_PET_LIMIT + interactBonus

      if (type === 'fish') {
        if ((limits?.fish_count ?? 0) >= fishLimit) {
          return reply.code(429).send({ error: 'Daily fish limit reached', limit: fishLimit })
        }
      }
      if (type === 'pet') {
        if ((limits?.pet_count ?? 0) >= petLimit) {
          return reply.code(429).send({ error: 'Daily pet limit reached', limit: petLimit })
        }
      }

      const now = Math.floor(Date.now() / 1000)

      if (type === 'gift') {
        if (!item_id) return reply.code(400).send({ error: 'item_id required for gift' })
        const owned = stmts.getUserItem.get({ user_id: from_user, item_id }) as { quantity: number } | undefined
        if (!owned || owned.quantity <= 0) {
          return reply.code(400).send({ error: 'You do not own this item' })
        }
        const giftLuck = getUserSkillEffect(from_user, 'gift_luck')
        const keepItem = Math.random() * 100 < giftLuck
        db.transaction(() => {
          if (!keepItem) {
            stmts.decrementUserItem.run({ user_id: from_user, item_id, amount: 1 })
            stmts.deleteUserItem.run({ user_id: from_user, item_id })
          }
          stmts.upsertUserItem.run({ user_id: to_user, item_id, obtained_at: now })
        })()
      }

      stmts.insertInteraction.run({ from_user, to_user, type, item_id: item_id ?? null, created_at: now })

      if (type === 'fish') {
        stmts.upsertDailyInteraction.run({ user_id: from_user, date, fish_inc: 1, pet_inc: 0 })
      } else if (type === 'pet') {
        stmts.upsertDailyInteraction.run({ user_id: from_user, date, fish_inc: 0, pet_inc: 1 })
      }

      trackDailyActivity(from_user, 'interact')

      const fromUser = stmts.getUserById.get({ id: from_user }) as { display_name: string } | undefined
      broadcastToUser(to_user, {
        type: 'interaction',
        interaction_type: type,
        from_user,
        from_name: fromUser?.display_name ?? 'Someone',
        item_id: item_id ?? null,
      })

      triggerAchievementCheck(app, from_user)
      return { ok: true, type }
    },
  )

}
