import type { FastifyInstance } from 'fastify'
import { stmts } from '../db/index'
import { describeAppCategory, getAllCategories, isLockScreenApp } from '../services/app-category'
import { aggregate, clip, summarizeRange, type UsageMode } from '../services/usage-report'
import { interactionTotal, interactionWeek, readInteractionMinutes } from '../services/interaction-minutes'
import type { Session } from '../services/session'

interface RangeQuery {
  start?: string
  end?: string
  device_id?: string
  user_id?: string
}

interface DayReportQuery extends RangeQuery {
  usage_mode?: UsageMode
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
  usage_mode?: UsageMode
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

function foregroundSessions(start: number, end: number, device?: string): Session[] {
  if (end <= start) return []
  return getSessions(start, end, device).filter(session => !isLockScreenApp(session.app_name))
}

function validWeekBounds(bounds: number[]): boolean {
  return bounds.length === 8 && bounds.every((bound, index) => {
    if (!validTimestamp(bound)) return false
    if (index === 0) return true
    const length = bound - bounds[index - 1]
    return length >= DAY - 7200 && length <= DAY + 7200
  })
}

function aggregateWeek(sessions: Session[], bounds: number[], until: number, mode: UsageMode = 'device_sum') {
  return bounds.slice(0, 7).flatMap((start, day_index) =>
    summarizeRange(sessions, start, Math.min(until, bounds[day_index + 1]), mode).map(row => ({ day_index, ...row })),
  )
}

function comparedDays(bounds: number[], end: number): number {
  return bounds.slice(0, 7).filter(start => start < end).length
}

export async function usageRoutes(app: FastifyInstance): Promise<void> {
  const selector = { type: 'string', minLength: 1, maxLength: 200 }
  const usageMode = { enum: ['device_sum', 'deduplicated'] }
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

  app.get<{ Querystring: DayReportQuery }>('/api/usage/day-report', {
    schema: {
      querystring: {
        type: 'object',
        required: ['start', 'end'],
        properties: { start: selector, end: selector, device_id: selector, usage_mode: usageMode },
      },
    },
  }, (req, reply) => {
    const start = Number(req.query.start)
    const end = Number(req.query.end)
    if (!validTimestamp(start) || !validTimestamp(end) || end <= start || end - start > 26 * 3600) {
      return reply.code(400).send({ error: 'Invalid day report range' })
    }
    const { device_id, usage_mode = 'device_sum' } = req.query
    const cutoff = Math.min(end, Math.floor(Date.now() / 1000))
    const rows = foregroundSessions(start, cutoff, device_id)
    const summary = summarizeRange(rows, start, cutoff, usage_mode)
    const interactionMinutes = interactionTotal(
      readInteractionMinutes(start, cutoff, device_id), start, cutoff, usage_mode,
    )
    return { summary, timeline: clip(rows, start, cutoff), interaction_minutes: interactionMinutes }
  })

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
    return aggregateWeek(foregroundSessions(bounds[0], bounds[7], device_id), bounds, bounds[7])
  })

  app.get<{ Querystring: WeekComparisonQuery }>('/api/usage/weekly-comparison', {
    schema: {
      querystring: {
        type: 'object',
        required: ['day_bounds', 'previous_day_bounds', 'until', 'previous_until'],
        properties: {
          day_bounds: selector, previous_day_bounds: selector, until: selector, previous_until: selector,
          device_id: selector, usage_mode: usageMode,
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

    const { device_id, usage_mode = 'device_sum' } = req.query
    const now = Math.floor(Date.now() / 1000)
    const currentCutoff = Math.min(until, now)
    const previousCutoff = Math.min(previousUntil, now)
    const rows = foregroundSessions(previousBounds[0], Math.max(currentCutoff, previousCutoff), device_id)
    const current = aggregateWeek(rows, bounds, currentCutoff, usage_mode)
    const previous = aggregateWeek(rows, previousBounds, previousCutoff, usage_mode)
    const input = readInteractionMinutes(previousBounds[0], Math.max(currentCutoff, previousCutoff), device_id)
    const names = new Set([...current, ...previous].map(row => row.app_name))
    return {
      current,
      previous,
      interaction: {
        current: interactionWeek(input, bounds, currentCutoff, usage_mode),
        previous: interactionWeek(input, previousBounds, previousCutoff, usage_mode),
      },
      applications: [...names].map(describeAppCategory),
      categories: getAllCategories(),
    }
  })
}
