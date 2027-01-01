import type { FastifyInstance } from 'fastify'
import db, { stmts } from '../db/index'
import { recordSession } from '../services/session'
import { accumulateEnergy } from '../services/energy'
import { accumulateResources } from '../services/resources'
import { getCategoryQualityBonus } from '../services/intensity'
import { categorizeApp, isLockScreenApp } from '../services/app-category'
import { notifyAchievements } from '../services/achievements'
import { INPUT_MINUTE_LOOKBACK, MINUTE_SECONDS, minuteFloor, recordInputMinutes } from '../services/interaction-minutes'

interface InputEvents {
  keyboard: number
  mouse:    number
}

interface AiContext {
  activity_type?: 'work' | 'entertainment' | 'communication' | 'browsing' | 'creative' | 'other'
  description?:   string
  details?:       string
  apps_visible?:  string[]
  is_idle?:       boolean
}

interface HeartbeatBody {
  device_id:    string
  device_name:  string
  device_type?: string
  app_name:     string
  app_title?:   string
  timestamp?:   number
  sample_id?:   string
  interval_start?: number
  // iOS Shortcuts sends 'open' when an app is launched, 'close' when it exits.
  // PC clients omit this field (continuous heartbeat model instead).
  event?:       'open' | 'close'
  segment_id?:  string
  input_date?:  string
  input_events?: InputEvents
  interaction_minutes?: number[]
  ai_context?:   AiContext
}

const shortText = { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' }
const inputCount = { type: 'integer', minimum: 0, maximum: 1_000_000 }

const bodySchema = {
  type: 'object',
  required: ['device_id', 'device_name', 'app_name'],
  properties: {
    device_id: shortText,
    device_name: shortText,
    device_type: shortText,
    app_name: shortText,
    app_title: { type: 'string', maxLength: 4096 },
    timestamp: { type: 'integer', minimum: 1 },
    sample_id: { type: 'string', pattern: '^[0-9a-f]{32}$' },
    interval_start: { type: 'integer', minimum: 1 },
    event: { enum: ['open', 'close'] },
    segment_id: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' },
    input_date: { type: 'string', pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' },
    input_events: {
      type: 'object',
      required: ['keyboard', 'mouse'],
      properties: { keyboard: inputCount, mouse: inputCount },
    },
    interaction_minutes: {
      type: 'array', maxItems: INPUT_MINUTE_LOOKBACK / MINUTE_SECONDS + 1, uniqueItems: true,
      items: { type: 'integer', minimum: MINUTE_SECONDS, multipleOf: MINUTE_SECONDS },
    },
    ai_context: {
      type: 'object',
      properties: {
        activity_type: { enum: ['work', 'entertainment', 'communication', 'browsing', 'creative', 'other'] },
        description: { type: 'string', maxLength: 4096 },
        details: { type: 'string', maxLength: 4096 },
        apps_visible: { type: 'array', maxItems: 100, items: shortText },
        is_idle: { type: 'boolean' },
      },
    },
  },
}

function supportsDeliveryStatus(body: HeartbeatBody): boolean {
  return body.timestamp !== undefined && Boolean(body.segment_id) && !body.event
}

const storeHeartbeat = db.transaction((body: HeartbeatBody, ts: number) => {
  const {
    device_id, device_name, device_type = 'unknown', app_name, app_title,
    event, input_events, ai_context, segment_id, input_date, interval_start, sample_id,
  } = body
  const erased = interval_start === undefined
    ? stmts.findDeletedActivity.get({ device_id, timestamp: ts })
    : stmts.findDeletedActivityOverlap.get({ device_id, start: interval_start, end: ts })
  if (erased) return { result: 'erased' } as const
  const receipt = sample_id ? { device_id, sample_id, timestamp: ts, interval_start: interval_start ?? null } : undefined
  if (receipt) {
    const stored = stmts.getHeartbeatReceipt.get(receipt) as { timestamp: number } | undefined
    if (stored) return { result: stored.timestamp === ts ? 'duplicate' : 'stale' } as const
  }
  const previous = stmts.getDeviceLastSeen.get({ id: device_id }) as { last_seen: number } | undefined
  if (previous && ts < previous.last_seen) return { result: 'stale' } as const

  const active = stmts.getActiveSession.get({ device_id }) as { app_name: string; end_time: number; segment_id: string | null } | undefined
  if (event === 'close' && active?.app_name !== app_name) return { result: 'stale' } as const
  if (event !== 'close' && active?.end_time === ts && active.app_name === app_name && active.segment_id === (segment_id ?? null)) {
    if (receipt) stmts.insertHeartbeatReceipt.run(receipt)
    return { result: 'duplicate' } as const
  }
  if (supportsDeliveryStatus(body) && ts === previous?.last_seen) return { result: 'stale' } as const
  if (interval_start !== undefined && previous && interval_start < previous.last_seen) return { result: 'stale' } as const

  stmts.upsertDevice.run({ id: device_id, name: device_name, type: device_type, last_seen: ts })
  recordSession({
    deviceId: device_id, deviceType: device_type, appName: app_name, appTitle: app_title ?? null,
    timestamp: ts, intervalStart: interval_start, event, segmentId: segment_id, input: input_events,
  })

  if (body.interaction_minutes && !event && !isLockScreenApp(app_name) && device_type !== 'ios') {
    recordInputMinutes(device_id, ts, body.interaction_minutes, interval_start)
  }

  if (ai_context && event !== 'close') {
    stmts.insertSnapshot.run({
      device_id,
      timestamp: ts,
      app_name,
      activity_type: ai_context.activity_type ?? null,
      description: ai_context.description ?? null,
      details: ai_context.details ?? null,
      apps_visible: ai_context.apps_visible ? JSON.stringify(ai_context.apps_visible) : null,
      is_idle: ai_context.is_idle ? 1 : 0,
    })
  }
  let userId: string | null = null
  let announceEnergy: ReturnType<typeof accumulateEnergy> = undefined
  if (event !== 'close' && input_events && (input_events.keyboard || input_events.mouse)) {
    userId = (stmts.getUserIdByDevice.get({ device_id }) as { user_id: string | null }).user_id
    if (input_date && userId) {
      stmts.upsertDailyInput.run({
        user_id: userId, date: input_date, keyboard: input_events.keyboard, mouse: input_events.mouse,
      })
    }
    announceEnergy = accumulateEnergy(device_id, input_events)
    const category = categorizeApp(app_name, ai_context?.activity_type)
    const qualityBonus = category && userId ? getCategoryQualityBonus(userId, category) : 0
    accumulateResources(device_id, app_name, input_events, ai_context?.activity_type, qualityBonus, input_date, ts)
  }
  if (receipt) stmts.insertHeartbeatReceipt.run(receipt)
  return { result: 'accepted', userId: input_date ? userId : null, announceEnergy } as const
})

export async function heartbeatRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: HeartbeatBody }>(
    '/api/heartbeat',
    { schema: { body: bodySchema }, bodyLimit: 64 * 1024 },
    async (req, reply) => {
      const now = Math.floor(Date.now() / 1000)
      const ts = req.body.timestamp ?? now
      if (ts > now + 300) {
        return reply.code(req.body.sample_id ? 425 : 400).send({ error: 'Timestamp is too far in the future' })
      }
      const intervalStart = req.body.interval_start
      if (req.body.sample_id && !supportsDeliveryStatus(req.body)) {
        return reply.code(400).send({ error: 'sample_id requires a desktop timestamp and segment' })
      }
      if (intervalStart !== undefined && (!supportsDeliveryStatus(req.body) || ts <= intervalStart || ts - intervalStart > 30)) {
        return reply.code(400).send({ error: 'Invalid foreground interval' })
      }
      const minute = minuteFloor(ts)
      if (req.body.interaction_minutes?.some(value => intervalStart === undefined
        ? value > minute || value < minute - INPUT_MINUTE_LOOKBACK
        : value < minuteFloor(intervalStart) || value >= ts)) {
        return reply.code(400).send({ error: 'Interaction minutes are outside the heartbeat window' })
      }
      const inputDate = req.body.input_date
      if (inputDate) {
        const midnight = Date.parse(`${inputDate}T00:00:00Z`) / 1000
        if (!Number.isFinite(midnight) || new Date(midnight * 1000).toISOString().slice(0, 10) !== inputDate
          || ts < midnight - 14 * 3600 || ts >= midnight + 36 * 3600) {
          return reply.code(400).send({ error: 'Invalid input_date for timestamp' })
        }
      }
      const stored = storeHeartbeat.immediate(req.body, ts)
      const response = supportsDeliveryStatus(req.body)
        ? { ok: true, result: stored.result, sample_id: req.body.sample_id } : { ok: true }
      if (stored.result !== 'accepted') return response
      try { stored.announceEnergy?.() } catch (err) {
        app.log.error('[heartbeat] level notification failed: %s', (err as Error).message)
      }

      if (stored.userId) {
        try { notifyAchievements(stored.userId) } catch (err) {
          app.log.error('[heartbeat] achievement check failed: %s', (err as Error).message)
        }
      }

      return response
    },
  )
}
