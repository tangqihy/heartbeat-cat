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
