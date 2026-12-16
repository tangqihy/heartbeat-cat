import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp, cleanUserData, createTestUser, stmts } from './helpers'

let app: FastifyInstance

beforeAll(async () => { app = await buildApp() })
beforeEach(() => cleanUserData())

describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toHaveProperty('ok', true)
    expect(res.json()).toHaveProperty('ts')
  })
})

describe('POST /api/heartbeat', () => {
  it('accepts a valid heartbeat', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: {
        device_id: 'dev-1',
        device_name: 'MyPC',
        device_type: 'windows',
        app_name: 'VSCode',
        app_title: 'test.ts',
      },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ ok: true })
  })

  it('rejects missing required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: { device_id: 'dev-1' },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json()).toHaveProperty('error')
  })

  it('registers the device', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: { device_id: 'dev-hb', device_name: 'HBDevice', app_name: 'Chrome' },
    })
    const devRes = await app.inject({ method: 'GET', url: '/api/devices' })
    const devices = devRes.json()
    expect(devices.some((d: { id: string }) => d.id === 'dev-hb')).toBe(true)
  })

  it('creates a session after app switch', async () => {
    const now = Math.floor(Date.now() / 1000)
    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: { device_id: 'dev-s', device_name: 'PC', app_name: 'AppA', timestamp: now },
    })
    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: { device_id: 'dev-s', device_name: 'PC', app_name: 'AppB', timestamp: now + 10 },
    })

    const start = now - 1
    const end = now + 100
    const res = await app.inject({
      method: 'GET',
      url: `/api/usage/timeline?start=${start}&end=${end}&device_id=dev-s`,
    })
    const sessions = res.json()
    expect(sessions.length).toBe(1)
    expect(sessions[0].app_name).toBe('AppA')
    expect(sessions[0].duration).toBe(10)
  })

  it('accumulates energy for registered user', async () => {
    const user = createTestUser('EnergyUser')
    const now = Math.floor(Date.now() / 1000)

    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: {
        device_id: user.device_id,
        device_name: 'PC',
        app_name: 'VSCode',
        timestamp: now,
        input_events: { keyboard: 50, mouse: 20 },
      },
    })

    const res = await app.inject({
      method: 'GET',
      url: `/api/user/energy?user_id=${user.id}`,
    })
    expect(res.json().energy).toBe(70)
  })

  it('handles iOS close event', async () => {
    const now = Math.floor(Date.now() / 1000)
    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: {
        device_id: 'ios-dev', device_name: 'iPhone', device_type: 'ios',
        app_name: 'Safari', timestamp: now,
      },
    })
    await app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: {
        device_id: 'ios-dev', device_name: 'iPhone', device_type: 'ios',
        app_name: 'Safari', timestamp: now + 300, event: 'close',
      },
    })

    const res = await app.inject({
      method: 'GET',
      url: `/api/usage/timeline?start=${now - 1}&end=${now + 500}&device_id=ios-dev`,
    })
    const sessions = res.json()
    expect(sessions.length).toBe(1)
    expect(sessions[0].duration).toBe(300)
  })
})

describe('GET /api/devices', () => {
  it('returns empty list initially', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/devices' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual([])
  })
})

describe('Usage APIs', () => {
  it('GET /api/usage/summary rejects invalid params', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/usage/summary?start=0&end=0',
    })
    expect(res.statusCode).toBe(400)
  })

  it('GET /api/usage/summary returns aggregated data', async () => {
    const now = Math.floor(Date.now() / 1000)
    stmts.upsertDevice.run({ id: 'ud1', name: 'PC', type: 'win', last_seen: now })
    stmts.insertSession.run({
      device_id: 'ud1', app_name: 'VSCode', app_title: null,
      start_time: now, end_time: now + 100, duration: 100,
      keyboard_events: 50, mouse_events: 10,
    })
    stmts.insertSession.run({
      device_id: 'ud1', app_name: 'VSCode', app_title: null,
      start_time: now + 200, end_time: now + 300, duration: 100,
      keyboard_events: 30, mouse_events: 5,
    })

    const res = await app.inject({
      method: 'GET',
      url: `/api/usage/summary?start=${now - 1}&end=${now + 500}&device_id=all`,
    })
    const data = res.json()
    expect(data.length).toBe(1)
    expect(data[0].total_duration).toBe(200)
    expect(data[0].total_keyboard).toBe(80)
  })

  it('GET /api/usage/weekly returns by day_index', async () => {
    const weekStart = Math.floor(Date.now() / 1000)
    stmts.upsertDevice.run({ id: 'wd1', name: 'PC', type: 'win', last_seen: weekStart })
    stmts.insertSession.run({
      device_id: 'wd1', app_name: 'Chrome', app_title: null,
      start_time: weekStart + 100, end_time: weekStart + 200, duration: 100,
      keyboard_events: 10, mouse_events: 5,
    })

    const res = await app.inject({
      method: 'GET',
      url: `/api/usage/weekly?week_start=${weekStart}&device_id=all`,
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().length).toBeGreaterThanOrEqual(1)
  })
})

describe('Persistence and date boundaries', () => {
  const day = 86400
  const midnight = Math.floor(Date.now() / 1000) - day
  const beat = (timestamp: number, appName = 'Editor', events = 0) => app.inject({
    method: 'POST',
    url: '/api/heartbeat',
    payload: {
      device_id: 'persistent', device_name: 'Mac', device_type: 'macos', app_name: appName, timestamp,
      input_events: { keyboard: events, mouse: 0 },
    },
  })

  it('shows the current app and clips usage across midnight without duplicating input', async () => {
    expect((await beat(midnight - 10, 'Editor', 7)).statusCode).toBe(200)
    expect((await beat(midnight + 10, 'Editor', 6)).statusCode).toBe(200)
    await beat(midnight + 10, 'Editor', 6)
    await beat(midnight - 5, 'Browser', 10)
    const before = await app.inject(`/api/usage/summary?start=${midnight - day}&end=${midnight}`)
    expect(before.json()).toEqual([{ app_name: 'Editor', total_duration: 10, total_keyboard: 6, total_mouse: 0 }])
    const after = await app.inject(`/api/usage/timeline?start=${midnight}&end=${midnight + day}`)
    expect(after.json()).toMatchObject([{ app_name: 'Editor', start_time: midnight, duration: 10, keyboard_events: 7 }])
    await beat(midnight + 100, 'Browser')
    const afterGap = await app.inject(`/api/usage/timeline?start=${midnight}&end=${midnight + day}`)
    expect(afterGap.json()).toMatchObject([{ app_name: 'Editor', duration: 10 }])
  })

  it('accepts browser-supplied calendar boundaries for a 23-hour day', async () => {
    const firstDay = midnight - 23 * 3600
    const bounds = [firstDay, ...Array.from({ length: 7 }, (_, i) => midnight + i * day)]
    await beat(midnight - 7)
    await beat(midnight + 16)
    const response = await app.inject(`/api/usage/weekly?week_start=${firstDay}&day_bounds=${bounds.join(',')}`)
    expect(response.json()).toMatchObject([
      { day_index: 0, total_duration: 7 },
      { day_index: 1, total_duration: 16 },
    ])
    expect((await app.inject(`/api/usage/weekly?week_start=${firstDay}&day_bounds=1,2`)).statusCode).toBe(400)
  })

  it('validates heartbeat payloads before registering a device', async () => {
    const core = { device_id: 'bad-input', device_name: 'PC', app_name: 'Editor' }
    for (const payload of [
      { ...core, app_name: 123 },
      { ...core, device_id: ' ' },
      { ...core, timestamp: Date.now() },
      { ...core, input_events: { keyboard: -1, mouse: 0 } },
    ]) {
      expect((await app.inject({ method: 'POST', url: '/api/heartbeat', payload })).statusCode).toBe(400)
    }
    expect((await app.inject('/api/devices')).json()).toEqual([])
  })

  it('registers a desktop profile before the first heartbeat and reconnects to the same profile', async () => {
    const registration = { method: 'POST' as const, url: '/api/user/register', payload: {
      device_id: 'persistent', display_name: 'Home Mac',
    } }
    const first = await app.inject(registration)
    expect(first.statusCode).toBe(200)
    const profile = first.json().user
    const again = await app.inject(registration)
    expect(again.json()).toMatchObject({ existing: true, user: { id: profile.id } })
    await beat(midnight)
    expect((await app.inject('/api/devices')).json()).toMatchObject([{
      id: 'persistent', user_id: profile.id, profile_name: 'Home Mac', last_seen: midnight,
    }])
    await beat(midnight + 10)
    const scoped = await app.inject(`/api/usage/summary?start=${midnight}&end=${midnight + day}&user_id=${profile.id}`)
    expect(scoped.json()).toMatchObject([{ app_name: 'Editor', total_duration: 10 }])
    const other = await app.inject(`/api/usage/summary?start=${midnight}&end=${midnight + day}&user_id=another-profile`)
    expect(other.json()).toEqual([])
  })
})

describe('Private instance access', () => {
  it('requires the instance key for data and mutations while keeping health public', async () => {
    const apiKey = 'instance-key-used-only-in-tests'
    const secured = await buildApp({ apiKey, serveWeb: false })
    try {
      expect((await secured.inject('/health')).statusCode).toBe(200)
      for (const url of ['/api/devices', '/api/usage/timeline?start=1&end=2', '/api/items/catalog']) {
        expect((await secured.inject(url)).statusCode).toBe(401)
        const result = await secured.inject({ url, headers: { authorization: `Bearer ${apiKey}` } })
        expect(result.statusCode).toBe(200)
        expect(result.headers['cache-control']).toBe('no-store')
      }
      for (const url of ['/api/heartbeat', '/api/user/register', '/api/box/open']) {
        expect((await secured.inject({ method: 'POST', url, payload: {} })).statusCode).toBe(401)
      }
      expect((await secured.inject('/ws?user_id=unknown')).statusCode).toBe(401)
    } finally {
      await secured.close()
    }
  })
})

describe('Desktop observation segments', () => {
  it('preserves pre-pause usage without bridging an unobserved interval on the same app', async () => {
    const deviceId = 'segmented-desktop'
    const registration = await app.inject({
      method: 'POST', url: '/api/user/register', payload: { device_id: deviceId, display_name: 'Segment User' },
    })
    expect(registration.statusCode).toBe(200)
    const userId = registration.json().user.id
    const start = Math.floor(Date.now() / 1000) - 60
    const inputDate = new Date(start * 1000).toISOString().slice(0, 10)
    const send = (offset: number, segmentId: string) => app.inject({
      method: 'POST',
      url: '/api/heartbeat',
      payload: {
        device_id: deviceId, device_name: 'Desktop', device_type: 'macos',
        app_name: 'Editor', timestamp: start + offset, segment_id: segmentId,
        input_date: inputDate, input_events: { keyboard: 1, mouse: 2 },
      },
    })

    for (const [offset, segment] of [[0, 'before'], [10, 'before'], [10, 'before'], [15, 'after'], [25, 'after']] as const) {
      expect((await send(offset, segment)).statusCode).toBe(200)
    }
    const usage = await app.inject(`/api/usage/timeline?start=${start}&end=${start + 30}&device_id=${deviceId}`)
    expect(usage.json()).toMatchObject([
      { start_time: start, end_time: start + 10, duration: 10 },
      { start_time: start + 15, end_time: start + 25, duration: 10 },
    ])
    const stats = await app.inject(`/api/user/daily-input?user_id=${userId}&date=${inputDate}`)
    expect(stats.json()).toMatchObject({ keyboard: 4, mouse: 8 })
  })

  it('rejects invalid local dates before recording desktop activity', async () => {
    const response = await app.inject({
      method: 'POST', url: '/api/heartbeat',
      payload: { device_id: 'desktop', device_name: 'Desktop', app_name: 'Editor', input_date: '2026-02-30' },
    })
    expect(response.statusCode).toBe(400)
    expect((await app.inject('/api/devices')).json()).toEqual([])
  })
})
