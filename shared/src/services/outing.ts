import { randomInt, randomUUID } from 'node:crypto'
import db, {stmts} from '../db/index'

const current = db.prepare('SELECT remaining FROM outing_progress WHERE user_id=?')
const advance = db.prepare(`
  INSERT INTO outing_progress(user_id, remaining) VALUES (?,?)
  ON CONFLICT(user_id) DO UPDATE SET remaining=excluded.remaining
`)
const otherDevice = db.prepare(`
  SELECT 1 FROM interaction_minutes m JOIN devices d ON m.device_id=d.id
  WHERE d.user_id=? AND m.minute_start=? AND m.had_input=1 AND d.id<>? LIMIT 1
`)
const catalog = db.prepare('SELECT id FROM item_catalog ORDER BY id')
const enqueue = db.prepare('INSERT INTO outing_gifts (id,user_id,item_id) VALUES (?,?,?)')
const pending = db.prepare(`
  SELECT g.id,g.item_id,c.name,c.category FROM outing_gifts g JOIN item_catalog c ON c.id=g.item_id
  WHERE g.user_id=? AND g.shown=0 ORDER BY g.rowid LIMIT 1
`)
const acknowledge = db.prepare('UPDATE outing_gifts SET shown=1 WHERE user_id=? AND id=? AND shown=0')

// Called inside storeHeartbeat, only on a new active minute or a 0 -> 1 transition.
// Inventory and the presentation receipt are committed together, independent of UI delivery.
export function creditOuting(device: string, minute: number) {
  const user = (stmts.getUserIdByDevice.get({device_id:device}) as {user_id:string|null} | undefined)?.user_id
  if (!user || otherDevice.get(user,minute,device)) return
  const state = current.get(user) as {remaining:number} | undefined
  const remaining = (state?.remaining ?? randomInt(1,4))-1
  if (remaining > 0) { advance.run(user,remaining); return }
  const items = catalog.all() as {id:string}[]
  if (!items.length) { advance.run(user,1); return }
  const item = items[randomInt(items.length)]
  stmts.upsertUserItem.run({user_id:user,item_id:item.id,obtained_at:minute})
  enqueue.run(randomUUID(),user,item.id)
  advance.run(user,randomInt(45,91))
}

export function outingUpdate(device:string, user:string, shown?:string) {
  const bound = stmts.getUserIdByDevice.get({device_id:device}) as {user_id:string|null} | undefined
  if (!bound || bound.user_id !== user) return null
  if (shown) acknowledge.run(user,shown)
  return {gift:pending.get(user) ?? null}
}
