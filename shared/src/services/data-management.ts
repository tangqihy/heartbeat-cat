import db from '../db/index'

export const BACKUP_LIMIT = 64 * 1024 * 1024
const FORMAT = 'heartbeat-cat.server-backup'

// Dependencies precede dependent tables so restore also works with foreign keys enabled.
const tables = [
  'users', 'devices', 'app_category_overrides', 'sessions', 'active_sessions',
  'heartbeat_snapshots', 'interaction_minutes', 'deleted_activity_ranges', 'heartbeat_receipts',
  'item_catalog', 'achievement_catalog', 'quest_templates', 'quest_shop',
  'user_items', 'user_equipped', 'friends', 'user_energy', 'daily_input_stats',
  'user_achievements', 'interactions', 'daily_interaction_limits', 'user_level',
  'user_skills', 'user_quests', 'user_tokens', 'daily_activity', 'user_resources',
  'daily_resource_stats', 'user_box_roadmap', 'outing_progress', 'outing_gifts',
] as const

type Cell = string | number | null
type Column = { name: string; type: string; notnull: number; pk: number }

const backupTables = tables.map(name => {
  const columns = db.pragma(`table_info(${name})`) as Column[]
  const columnNames = columns.map(column => column.name)
  return {
    name, columns, columnNames,
    read: db.prepare(`SELECT ${columnNames.join(', ')} FROM ${name}`).raw(),
    clear: db.prepare(`DELETE FROM ${name}`),
    insert: db.prepare(`INSERT INTO ${name} (${columnNames.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`),
  }
})

export const exportBackup = db.transaction(() => {
  const snapshot = Object.fromEntries(backupTables.map(table => [table.name, {
    columns: table.columnNames, rows: table.read.all(),
  }]))
  return { format: FORMAT, version: 1, created_at: new Date().toISOString(), tables: snapshot }
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function validCell(value: unknown, column: Column): value is Cell {
  if (value === null) return !column.notnull && !column.pk
  return column.type === 'INTEGER' ? Number.isSafeInteger(value) : typeof value === 'string'
}

export function restoreBackup(backup: unknown): boolean {
  if (!isRecord(backup) || backup.format !== FORMAT || backup.version !== 1 || !isRecord(backup.tables)) return false
  const rowsByTable = backup.tables
  if (Object.keys(rowsByTable).some(name => !backupTables.some(table => table.name === name))) return false
  const validated: Cell[][][] = []
  for (const table of backupTables) {
    const data = rowsByTable[table.name]
    if (data === undefined && ['heartbeat_receipts','outing_progress','outing_gifts'].includes(table.name)) {
      validated.push([]) // Backup files made before durable heartbeat receipts.
      continue
    }
    if (!isRecord(data) || !Array.isArray(data.columns) || data.columns.length !== table.columns.length ||
        !data.columns.every((name, index) => name === table.columnNames[index]) || !Array.isArray(data.rows)) return false
    const rows = data.rows as unknown[]
    if (!rows.every(row => Array.isArray(row) && row.length === table.columns.length &&
        row.every((cell, index) => validCell(cell, table.columns[index])))) return false
    validated.push(rows as Cell[][])
  }
  importRows.immediate(validated)
  return true
}

const importRows = db.transaction((rows: Cell[][][]) => {
  for (const table of [...backupTables].reverse()) table.clear.run()
  for (const [index, table] of backupTables.entries()) {
    for (const row of rows[index]) table.insert.run(...row)
  }
})

export type ActivityDeletion =
  | { device_id: string }
  | { start: number; end: number; first_date: string; last_date: string }

interface SessionFragment {
  device_id: string
  app_name: string
  start_time: number
  end_time: number
}

const sessionFragments = db.prepare(`
  SELECT device_id, app_name, start_time, end_time FROM sessions
  WHERE (@device = '' OR device_id = @device) AND end_time >= @start AND start_time < @end
    AND (start_time < @start OR end_time > @end)
`)
const removeSessions = db.prepare(`
  DELETE FROM sessions WHERE (@device = '' OR device_id = @device) AND end_time >= @start AND start_time < @end
`)
const keepFragment = db.prepare(`
  INSERT INTO sessions (device_id, app_name, start_time, end_time, duration)
  VALUES (@device_id, @app_name, @start_time, @end_time, @end_time - @start_time)
`)
const removeSnapshots = db.prepare(`
  DELETE FROM heartbeat_snapshots WHERE (@device = '' OR device_id = @device)
    AND timestamp >= @start AND timestamp < @end
`)
const removeMinutes = db.prepare(`
  DELETE FROM interaction_minutes WHERE (@device = '' OR device_id = @device)
    AND minute_start >= @start AND minute_start < @end
`)
const removeReceipts = db.prepare(`
  DELETE FROM heartbeat_receipts WHERE (@device = '' OR device_id = @device)
    AND ((interval_start IS NULL AND timestamp >= @start AND timestamp < @end)
      OR (interval_start < @end AND timestamp > @start))
`)
const breakActiveSessions = db.prepare(`
  DELETE FROM active_sessions WHERE session_id IN (
    SELECT s.id FROM sessions s JOIN active_sessions a ON a.session_id = s.id
    WHERE (@device = '' OR s.device_id = @device)
      AND s.end_time < @end AND s.end_time + a.timeout_sec >= @start
  )
`)
const relatedRanges = db.prepare(`
  SELECT MIN(start_time) AS start, MAX(end_time) AS end FROM deleted_activity_ranges
  WHERE device_scope = @device AND start_time <= @end AND end_time >= @start
`)
const removeRanges = db.prepare(`
  DELETE FROM deleted_activity_ranges
  WHERE device_scope = @device AND start_time <= @end AND end_time >= @start
`)
const recordRange = db.prepare(`
  INSERT INTO deleted_activity_ranges (device_scope, start_time, end_time) VALUES (@device, @start, @end)
`)

const clearDailyTotals = ['daily_input_stats', 'daily_resource_stats'].map(table => ({
  byDate: db.prepare(`DELETE FROM ${table} WHERE date >= ? AND date <= ?`),
  byDevice: db.prepare(`DELETE FROM ${table} WHERE user_id = (
    SELECT d.user_id FROM devices d WHERE d.id = ? AND NOT EXISTS (
      SELECT 1 FROM devices other WHERE other.user_id = d.user_id AND other.id <> d.id
    )
  )`),
}))

const lookupDevice = db.prepare('SELECT last_seen FROM devices WHERE id = ?')
const lookupLastSeen = db.prepare('SELECT COALESCE(MAX(last_seen), 0) AS last_seen FROM devices')

export const deleteActivity = db.transaction((scope: ActivityDeletion, now: number) => {
  const device = 'device_id' in scope ? scope.device_id : ''
  const found = (device ? lookupDevice.get(device) : lookupLastSeen.get()) as { last_seen: number } | undefined
  if (!found) return null
  const cutoff = Math.max(found.last_seen, now) + 1
  const range = { device, start: 'start' in scope ? scope.start : 0, end: 'end' in scope ? Math.min(scope.end, cutoff) : cutoff }
  breakActiveSessions.run(range)
  const fragments = sessionFragments.all(range) as SessionFragment[]
  const sessions = removeSessions.run(range).changes
  for (const session of fragments) {
    // Legacy sessions keep aggregate counts and the last title, so neither can be safely copied across a deletion boundary.
    if (session.start_time < range.start) keepFragment.run({ ...session, end_time: range.start })
    if (session.end_time > range.end) keepFragment.run({ ...session, start_time: range.end })
  }
  const snapshots = removeSnapshots.run(range).changes
  const minutes = removeMinutes.run(range).changes
  removeReceipts.run(range)
  for (const totals of clearDailyTotals) {
    if ('device_id' in scope) totals.byDevice.run(scope.device_id)
    else totals.byDate.run(scope.first_date, scope.last_date)
  }

  const existing = relatedRanges.get(range) as { start: number | null; end: number | null }
  removeRanges.run(range)
  recordRange.run({ device, start: Math.min(range.start, existing.start ?? range.start), end: Math.max(range.end, existing.end ?? range.end) })
  return { sessions, snapshots, minutes }
})
