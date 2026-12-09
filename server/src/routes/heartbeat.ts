import { FastifyInstance } from 'fastify'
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

const storeHeartbeat = db.transaction((body: HeartbeatBody, ts: number) => {
  const {
    device_id, device_name, device_type = 'unknown', app_name, app_title,
    event, input_events, ai_context, segment_id, input_date,
  } = body
  const previous = stmts.getDeviceLastSeen.get({ id: device_id }) as { last_seen: number } | undefined
  if (previous && ts < previous.last_seen) return false

  const active = stmts.getActiveSession.get({ device_id }) as { app_name: string; end_time: number; segment_id: string | null } | undefined
  if (event === 'close' && active?.app_name !== app_name) return false
  if (event !== 'close' && active?.end_time === ts && active.app_name === app_name && active.segment_id === (segment_id ?? null)) return false

  stmts.upsertDevice.run({ id: device_id, name: device_name, type: device_type, last_seen: ts })
  recordSession({
    deviceId: device_id, deviceType: device_type, appName: app_name, appTitle: app_title ?? null,
    timestamp: ts, event, segmentId: segment_id, input: input_events,
  })

  if (body.interaction_minutes && !event && !isLockScreenApp(app_name) && device_type !== 'ios') {
    recordInputMinutes(device_id, ts, body.interaction_minutes)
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
  if (!input_date || event === 'close' || !input_events || !input_events.keyboard && !input_events.mouse) return { userId: null }
  const user = stmts.getUserIdByDevice.get({ device_id }) as { user_id: string | null }
  if (user.user_id) {
    stmts.upsertDailyInput.run({
      user_id: user.user_id, date: input_date, keyboard: input_events.keyboard, mouse: input_events.mouse,
    })
  }
  return { userId: user.user_id }
})

export async function heartbeatRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: HeartbeatBody }>(
    '/api/heartbeat',
    { schema: { body: bodySchema }, bodyLimit: 64 * 1024 },
    async (req, reply) => {
      const now = Math.floor(Date.now() / 1000)
      const ts = req.body.timestamp ?? now
      if (ts > now + 300) {
        return reply.code(400).send({ error: 'Timestamp is too far in the future' })
      }
      const minute = minuteFloor(ts)
      if (req.body.interaction_minutes?.some(value => value > minute || value < minute - INPUT_MINUTE_LOOKBACK)) {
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
      const { event, device_id, app_name, input_events, ai_context } = req.body
      if (!stored || event === 'close') return { ok: true }

      try {
        accumulateEnergy(device_id, input_events)
      } catch (err) {
        app.log.error('[heartbeat] accumulateEnergy failed: %s', (err as Error).message)
      }

      try {
        let qualityBonus = 0
        const category = categorizeApp(app_name, ai_context?.activity_type)
        if (category) {
          const row = stmts.getUserIdByDevice.get({ device_id }) as { user_id: string | null } | undefined
          if (row?.user_id) {
            qualityBonus = getCategoryQualityBonus(row.user_id, category)
          }
        }
        accumulateResources(device_id, app_name, input_events, ai_context?.activity_type, qualityBonus)
      } catch (err) {
        app.log.error('[heartbeat] accumulateResources failed: %s', (err as Error).message)
      }

      if (stored.userId) {
        try { notifyAchievements(stored.userId) } catch (err) {
          app.log.error('[heartbeat] achievement check failed: %s', (err as Error).message)
        }
      }

      return { ok: true }
    },
  )
}
