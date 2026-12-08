import { FastifyInstance } from 'fastify'
import db, { stmts } from '../db/index'
import { recordSession } from '../services/session'
import { accumulateEnergy } from '../services/energy'
import { accumulateResources } from '../services/resources'
import { getCategoryQualityBonus } from '../services/intensity'
import { categorizeApp } from '../services/app-category'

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
  input_events?: InputEvents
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
    input_events: {
      type: 'object',
      required: ['keyboard', 'mouse'],
      properties: { keyboard: inputCount, mouse: inputCount },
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

const storeHeartbeat = db.transaction((body: HeartbeatBody, ts: number): boolean => {
  const {
    device_id, device_name, device_type = 'unknown', app_name, app_title,
    event, input_events, ai_context,
  } = body
  const previous = stmts.getDeviceLastSeen.get({ id: device_id }) as { last_seen: number } | undefined
  if (previous && ts < previous.last_seen) return false

  const active = stmts.getActiveSession.get({ device_id }) as { app_name: string; end_time: number } | undefined
  if (event === 'close' && active?.app_name !== app_name) return false
  if (event !== 'close' && active?.end_time === ts && active.app_name === app_name) return false

  stmts.upsertDevice.run({ id: device_id, name: device_name, type: device_type, last_seen: ts })
  recordSession({
    deviceId: device_id, deviceType: device_type, appName: app_name, appTitle: app_title ?? null,
    timestamp: ts, event, input: input_events,
  })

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
  return true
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

      return { ok: true }
    },
  )
}
