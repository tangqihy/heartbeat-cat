import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { buildApp, cleanUserData, stmts } from './helpers'
import { categorizeApp } from '../src/services/app-category'

const DAY = 86400
const start = Date.parse('2026-03-09T04:00:00Z') / 1000
// The prior Sunday was 23 hours long in this browser's time zone.
const current = Array.from({ length: 8 }, (_, day) => start + day * DAY)
const previous = Array.from({ length: 8 }, (_, day) => day === 7 ? start : start - 7 * DAY + 3600 + day * DAY)

let app: FastifyInstance

beforeAll(async () => {
  app = await buildApp({ apiKey: 'weekly-report-test-key', serveWeb: false })
})
afterAll(async () => { await app.close() })
beforeEach(() => cleanUserData())

const auth = { authorization: 'Bearer weekly-report-test-key' }

function comparison(device?: string, until = current[2] + 3600, previousUntil = previous[2] + 3600) {
  const query = new URLSearchParams({
    day_bounds: current.join(','), previous_day_bounds: previous.join(','),
    until: String(until), previous_until: String(previousUntil),
  })
  if (device) query.set('device_id', device)
  return app.inject({ url: `/api/usage/weekly-comparison?${query}`, headers: auth })
}

function record(device: string, appName: string, from: number, to: number) {
  stmts.upsertDevice.run({ id: device, name: device, type: 'macos', last_seen: to })
  stmts.insertSession.run({
    device_id: device, app_name: appName, app_title: null, start_time: from, end_time: to,
    duration: to - from, keyboard_events: 0, mouse_events: 0,
  })
}

function override(appName: string, category: string | null, headers = auth) {
  return app.inject({
    method: 'PUT', url: '/api/app-categories/override', headers,
    payload: { app_name: appName, category },
  })
}

describe('Weekly comparison', () => {
  it('compares the same weekdays through both cutoffs, clips sessions, and isolates selected devices', async () => {
    record('laptop', 'Safari', current[2] + 1800, current[2] + 5400)
    record('laptop', 'Firefox', previous[2] + 1800, previous[2] + 2400)
    record('laptop', 'Later this week', current[3], current[3] + 100)
    record('laptop', 'Later last week', previous[3], previous[3] + 100)
    record('laptop', 'Lock Screen', current[0], current[0] + 100)
    record('deck', 'Steam', current[0], current[0] + 200)

    const response = await comparison('laptop')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      current: [{ app_name: 'Safari', day_index: 2, total_duration: 1800 }],
      previous: [{ app_name: 'Firefox', day_index: 2, total_duration: 600 }],
      applications: [
        { app_name: 'Safari', category: 'browser' },
        { app_name: 'Firefox', category: 'browser' },
      ],
    })
    expect((await comparison()).json().current.map((entry: { app_name: string }) => entry.app_name)).toEqual(['Steam', 'Safari'])
    expect((await comparison('laptop', current[7], previous[7])).json().previous).toHaveLength(2)
  })

  it('rejects mismatched calendar windows', async () => {
    expect((await comparison(undefined, current[2] + 3600, previous[3] + 3600)).statusCode).toBe(400)
    expect((await comparison(undefined, current[7] + 3600, previous[7])).statusCode).toBe(400)
  })
})

describe('Application classification', () => {
  it('corrects both weeks by normalized name, supports unclassified, and restores automatic behavior', async () => {
    record('laptop', 'Safari', current[1], current[1] + 300)
    record('laptop', ' safari ', previous[1], previous[1] + 250)
    const saved = await override(' SAFARI ', 'office')
    expect(saved.statusCode).toBe(200)
    expect(saved.json()).toMatchObject({ key: 'safari', category: 'office', overridden: true })
    expect(categorizeApp('Safari', 'entertainment')).toBe('office')

    const corrected = (await comparison('laptop')).json()
    expect(corrected.applications).toMatchObject([
      { app_name: 'Safari', key: 'safari', category: 'office', overridden: true },
      { app_name: ' safari ', key: 'safari', category: 'office', overridden: true },
    ])
    expect(corrected.current[0].total_duration).toBe(300)
    expect(corrected.previous[0].total_duration).toBe(250)
    expect((await override('Safari', null)).json()).toMatchObject({ category: null, overridden: true })
    expect(categorizeApp('Safari', 'browsing')).toBeNull()
    expect((await override('Safari', 'auto')).json()).toMatchObject({ category: 'browser', overridden: false })
    expect(categorizeApp('Safari')).toBe('browser')
  })

  it('requires the instance key and protects system labels from editing', async () => {
    expect((await override('Safari', 'office', {})).statusCode).toBe(401)
    expect((await override('Lock Screen', 'office')).statusCode).toBe(400)
    expect((await override('Safari', 'not-a-category')).statusCode).toBe(400)
    expect(categorizeApp('Safari')).toBe('browser')
  })
})

describe('Multi-device timing', () => {
  const dayReport = (mode?: string, device?: string) => {
    const query = new URLSearchParams({ start: String(start), end: String(start + DAY) })
    if (mode) query.set('usage_mode', mode)
    if (device) query.set('device_id', device)
    return app.inject({ url: `/api/usage/day-report?${query}`, headers: auth })
  }

  it('credits each overlapping second to one app and preserves recorded input counts and device timelines', async () => {
    record('desk', 'Editor', start + 10, start + 70)
    record('phone', 'Safari', start + 25, start + 55)
    record('deck', 'Game', start + 40, start + 65)
    record('phone', 'Safari', start + 65, start + 85)
    record('desk', 'Screen Locked', start + 85, start + 100)

    // The app loses the entire two seconds to a device that takes priority.
    stmts.insertSession.run({
      device_id: 'phone', app_name: 'Input only', app_title: null,
      start_time: start + 40, end_time: start + 42, duration: 2,
      keyboard_events: 4, mouse_events: 2,
    })

    const sum = (await dayReport()).json()
    const dedup = (await dayReport('deduplicated')).json()
    const duration = (rows: Array<{ total_duration: number }>) => rows.reduce((total, row) => total + row.total_duration, 0)
    expect(duration(sum.summary)).toBe(137)
    expect(duration(dedup.summary)).toBe(75)
    expect(dedup.summary).toMatchObject([
      { app_name: 'Safari', total_duration: 35 },
      { app_name: 'Game', total_duration: 25 },
      { app_name: 'Editor', total_duration: 15 },
      { app_name: 'Input only', total_duration: 0, total_keyboard: 4, total_mouse: 2 },
    ])
    expect(dedup.timeline).toEqual(sum.timeline)
    expect((await dayReport('device_sum', 'desk')).json().summary).toMatchObject([{ app_name: 'Editor', total_duration: 60 }])
    expect((await dayReport('invalid')).statusCode).toBe(400)
  })

  it('uses original start times when overlapping sessions cross local midnight', async () => {
    record('a', 'Day before', start - 100, start + 70)
    record('z', 'More recent', start - 10, start + 45)
    record('phone', 'New app', start + 45, start + 80)
    record('deck', 'After a gap', start + 90, start + 100)

    expect((await dayReport('deduplicated')).json().summary).toMatchObject([
      { app_name: 'More recent', total_duration: 45 },
      { app_name: 'New app', total_duration: 35 },
      { app_name: 'After a gap', total_duration: 10 },
    ])
  })

  it('applies the same timing policy to both weeks and to repeated use of the same app', async () => {
    record('desk', 'Editor', current[1] + 20, current[1] + 120)
    record('phone', 'Editor', current[1] + 70, current[1] + 150)
    record('desk', 'Safari', previous[1] + 20, previous[1] + 100)
    record('phone', 'Editor', previous[1] + 30, previous[1] + 60)
    const query = new URLSearchParams({
      day_bounds: current.join(','), previous_day_bounds: previous.join(','),
      until: String(current[7]), previous_until: String(previous[7]),
      usage_mode: 'deduplicated',
    })
    const url = `/api/usage/weekly-comparison?${query}`
    const response = await app.inject({ url, headers: auth })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      current: [{ app_name: 'Editor', total_duration: 130 }],
      previous: [{ app_name: 'Safari', total_duration: 50 }, { app_name: 'Editor', total_duration: 30 }],
    })
  })
})
