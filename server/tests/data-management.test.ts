import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp, cleanUserData, createTestUser, db, giveItem } from './helpers'

const token = 'secret-for-data-management-tests'
const headers = { authorization: `Bearer ${token}` }
const deleteHeaders = { ...headers, 'x-heartbeat-confirm': 'delete' }
const restoreHeaders = { ...headers, 'x-heartbeat-confirm': 'restore' }
const start = Date.parse('2025-06-15T00:00:00Z') / 1000
const end = start + 86400
let app: FastifyInstance

beforeAll(async () => { app = await buildApp({ apiKey: token, serveWeb: false }) })
beforeEach(cleanUserData)
afterAll(async () => { await app.close() })

function heartbeat(deviceId: string, timestamp: number, minutes = [timestamp - timestamp % 60]) {
  return app.inject({ method: 'POST', url: '/api/heartbeat', headers, payload: {
    device_id: deviceId, device_name: deviceId, device_type: 'macos', app_name: 'VS Code',
    timestamp, interaction_minutes: minutes, app_title: 'Private title', ai_context: { description: 'Private description' },
  } })
}

function insertSession(deviceId: string, from: number, to: number) {
  return db.prepare(`INSERT INTO sessions (device_id, app_name, app_title, start_time, end_time, duration, keyboard_events)
    VALUES (?, 'Editor', 'Title', ?, ?, ?, 7)`).run(deviceId, from, to, to - from)
}

describe('server data management', () => {
  it('requires authentication and confirmation, then restores records and cat inventory', async () => {
    const user = createTestUser('Backup cat')
    giveItem(user.id, 'scarf')
    const ts = Math.floor(Date.now() / 1000)
    await heartbeat(user.device_id, ts)
    expect((await app.inject({ url: '/api/data/backup' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'DELETE', url: '/api/data/activity', headers, payload: { device_id: user.device_id } })).statusCode).toBe(400)
    const backup = await app.inject({ url: '/api/data/backup', headers })
    expect(backup.statusCode).toBe(200)
    expect(backup.headers['content-disposition']).toMatch(/^attachment;/)
    expect(backup.body).toContain('Private title')
    expect(backup.body).not.toContain(token)

    cleanUserData()
    expect((await app.inject({ method: 'POST', url: '/api/data/restore', headers, payload: backup.json() })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/api/data/restore', headers: restoreHeaders, payload: backup.json() })).statusCode).toBe(200)
    expect(db.prepare('SELECT display_name FROM users').pluck().all()).toEqual(['Backup cat'])
    expect(db.prepare('SELECT item_id FROM user_items').pluck().all()).toContain('scarf')
    expect(db.prepare('SELECT description FROM heartbeat_snapshots').pluck().all()).toEqual(['Private description'])

    const bad = backup.json()
    bad.tables.devices.rows.push(bad.tables.devices.rows[0])
    expect((await app.inject({ method: 'POST', url: '/api/data/restore', headers: restoreHeaders, payload: bad })).statusCode).toBe(400)
    expect(db.prepare('SELECT display_name FROM users').pluck().all()).toEqual(['Backup cat'])
    expect(db.prepare('SELECT COUNT(*) FROM devices').pluck().get()).toBe(1)
  })

  it('isolates deletion by device, discards replayed heartbeats and accepts new activity', async () => {
    const ts = Math.floor(Date.now() / 1000) - 30
    await heartbeat('A', ts)
    await heartbeat('B', ts)
    const deletion = await app.inject({ method: 'DELETE', url: '/api/data/activity', headers: deleteHeaders, payload: { device_id: 'A' } })
    expect(deletion.json()).toEqual({ sessions: 1, snapshots: 1, minutes: 1 })
    expect((await heartbeat('A', ts + 5)).statusCode).toBe(200)
    expect(db.prepare('SELECT device_id FROM heartbeat_snapshots').pluck().all()).toEqual(['B'])
    expect(db.prepare('SELECT id FROM devices ORDER BY id').pluck().all()).toEqual(['A', 'B'])
    expect((await heartbeat('A', ts + 32)).statusCode).toBe(200)
    expect(db.prepare('SELECT device_id FROM heartbeat_snapshots ORDER BY id').pluck().all()).toEqual(['B', 'A'])
  })

  it('preserves out-of-range session time and keeps deleted minutes from being backfilled', async () => {
    await heartbeat('A', start - 60)
    await heartbeat('A', start)
    insertSession('A', start - 200, end + 200)
    const deletion = await app.inject({ method: 'DELETE', url: '/api/data/activity', headers: deleteHeaders,
      payload: { start, end, first_date: '2025-06-15', last_date: '2025-06-15' },
    })
    expect(deletion.statusCode).toBe(200)
    expect(db.prepare(`SELECT start_time, end_time, app_title, keyboard_events FROM sessions WHERE app_name = 'Editor' ORDER BY start_time`).all()).toEqual([
      { start_time: start - 200, end_time: start, app_title: null, keyboard_events: 0 },
      { start_time: end, end_time: end + 200, app_title: null, keyboard_events: 0 },
    ])
    expect((await heartbeat('A', end, [end - 60, end])).statusCode).toBe(200)
    expect(db.prepare('SELECT minute_start FROM interaction_minutes ORDER BY minute_start').pluck().all()).toEqual([start - 60, end])
  })
})
