import { FastifyInstance } from 'fastify'
import { stmts } from '../db/index'
import { describeAppCategory, getAllCategories, isLockScreenApp } from '../services/app-category'
import type { Session } from '../services/session'

interface RangeQuery {
  start?: string
  end?: string
  device_id?: string
  user_id?: string
}

interface WeeklyQuery {
  week_start?: string
  day_bounds?: string
  device_id?: string
}

interface WeekComparisonQuery {
  day_bounds: string
  previous_day_bounds: string
  until: string
  previous_until: string
  device_id?: string
}

const DAY = 86400
const MAX_TIMESTAMP = 253402300799 // 9999-12-31T23:59:59Z

function validTimestamp(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_TIMESTAMP
}

function getSessions(start: number, end: number, device?: string): Session[] {
  const range = { start, end }
  const rows = device && device !== 'all'
    ? stmts.getOverlappingDeviceSessions.all({ ...range, device_id: device })
    : stmts.getOverlappingSessions.all(range)
  return rows as Session[]
}

function aggregate(sessions: Session[]) {
  const apps = new Map<string, {
    app_name: string; total_duration: number; total_keyboard: number; total_mouse: number
  }>()
  for (const row of sessions) {
    const total = apps.get(row.app_name) ?? {
      app_name: row.app_name, total_duration: 0, total_keyboard: 0, total_mouse: 0,
    }
    total.total_duration += row.duration
    total.total_keyboard += row.keyboard_events
    total.total_mouse += row.mouse_events
    apps.set(row.app_name, total)
  }
  return [...apps.values()].sort((a, b) => b.total_duration - a.total_duration)
}

function clip(sessions: Session[], start: number, end: number): Session[] {
  const clipped: Session[] = []
  for (const row of sessions) {
    const from = Math.max(start, row.start_time)
    const to = Math.min(end, row.end_time)
    if (from >= to) continue

    // Legacy sessions store counts per interval. Allocate counts proportionally,
    // using cumulative rounding so adjacent ranges add back to the full count.
    const allocate = (count: number) =>
      Math.floor(count * ((to - row.start_time) / row.duration))
      - Math.floor(count * ((from - row.start_time) / row.duration))
    clipped.push({
      ...row,
      start_time: from,
      end_time: to,
      duration: to - from,
      keyboard_events: allocate(row.keyboard_events),
      mouse_events: allocate(row.mouse_events),
    })
  }
  return clipped
}

function validWeekBounds(bounds: number[]): boolean {
  return bounds.length === 8 && bounds.every((bound, index) => {
    if (!validTimestamp(bound)) return false
    if (index === 0) return true
    const length = bound - bounds[index - 1]
    return length >= DAY - 7200 && length <= DAY + 7200
  })
}

function aggregateWeek(sessions: Session[], bounds: number[], until: number) {
  return bounds.slice(0, 7).flatMap((start, day_index) =>
    aggregate(clip(sessions, start, Math.min(until, bounds[day_index + 1]))).map(row => ({ day_index, ...row })),
  )
}

function comparedDays(bounds: number[], end: number): number {
  return bounds.slice(0, 7).filter(start => start < end).length
}

export async function usageRoutes(app: FastifyInstance): Promise<void> {
  const selector = { type: 'string', minLength: 1, maxLength: 200 }
  const rangeSchema = {
    querystring: {
      type: 'object',
      properties: { start: selector, end: selector, device_id: selector, user_id: selector },
    },
  }
  for (const operation of ['summary', 'timeline'] as const) {
    app.get<{ Querystring: RangeQuery }>(`/api/usage/${operation}`, { schema: rangeSchema }, async (req, reply) => {
      const start = Number(req.query.start)
      const end = Number(req.query.end)
      if (!validTimestamp(start) || !validTimestamp(end) || end <= start) {
        return reply.code(400).send({ error: 'Invalid start/end timestamps' })
      }
      const { user_id, device_id } = req.query
      const rows = user_id
        ? stmts.getOverlappingUserSessions.all({ start, end, user_id }) as Session[]
        : getSessions(start, end, device_id)
      const filtered = user_id && device_id && device_id !== 'all'
        ? rows.filter(row => row.device_id === device_id)
        : rows
      const sessions = clip(filtered, start, end)
      return operation === 'timeline' ? sessions : aggregate(sessions)
    })
  }

  const weekSchema = {
    querystring: {
      type: 'object',
      properties: { week_start: selector, day_bounds: selector, device_id: selector },
    },
  }
  app.get<{ Querystring: WeeklyQuery }>('/api/usage/weekly', { schema: weekSchema }, async (req, reply) => {
    const { week_start, day_bounds, device_id } = req.query
    const weekStart = Number(week_start)
    const bounds = day_bounds === undefined
      ? Array.from({ length: 8 }, (_, i) => weekStart + i * DAY)
      : typeof day_bounds === 'string' ? day_bounds.split(',').map(Number) : []
    if (!validWeekBounds(bounds) || bounds[0] !== weekStart) {
      return reply.code(400).send({ error: 'Invalid week_start or day_bounds' })
    }
    return aggregateWeek(getSessions(bounds[0], bounds[7], device_id), bounds, bounds[7])
  })

  app.get<{ Querystring: WeekComparisonQuery }>('/api/usage/weekly-comparison', {
    schema: {
      querystring: {
        type: 'object',
        required: ['day_bounds', 'previous_day_bounds', 'until', 'previous_until'],
        properties: {
          day_bounds: selector, previous_day_bounds: selector, until: selector, previous_until: selector, device_id: selector,
        },
      },
    },
  }, async (req, reply) => {
    const bounds = req.query.day_bounds.split(',').map(Number)
    const previousBounds = req.query.previous_day_bounds.split(',').map(Number)
    const until = Number(req.query.until)
    const previousUntil = Number(req.query.previous_until)
    if (!validWeekBounds(bounds) || !validWeekBounds(previousBounds) || previousBounds[7] !== bounds[0]
      || !validTimestamp(until) || until < bounds[0] || until > bounds[7]
      || !validTimestamp(previousUntil) || previousUntil < previousBounds[0] || previousUntil > previousBounds[7]
      || comparedDays(bounds, until) !== comparedDays(previousBounds, previousUntil)) {
      return reply.code(400).send({ error: 'Invalid weekly comparison ranges' })
    }

    const rows = getSessions(previousBounds[0], until, req.query.device_id)
      .filter(session => !isLockScreenApp(session.app_name))
    const current = aggregateWeek(rows, bounds, until)
    const previous = aggregateWeek(rows, previousBounds, previousUntil)
    const names = new Set([...current, ...previous].map(row => row.app_name))
    return {
      current,
      previous,
      applications: [...names].map(describeAppCategory),
      categories: getAllCategories(),
    }
  })
}
