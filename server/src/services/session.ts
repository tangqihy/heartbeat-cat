import { stmts } from '../db/index'

export interface Session {
  device_id: string
  app_name: string
  app_title: string | null
  start_time: number
  end_time: number
  duration: number
  keyboard_events: number
  mouse_events: number
}

interface ActiveSession extends Session {
  id: number
  timeout_sec: number
  segment_id: string | null
}

interface InputEvents {
  keyboard: number
  mouse: number
}

const DEFAULT_TIMEOUT_SEC = 30
const IOS_TIMEOUT_SEC = 3 * 3600

interface Sample {
  deviceId: string
  appName: string
  appTitle: string | null
  timestamp: number
  intervalStart?: number
  deviceType: string
  event?: 'open' | 'close'
  segmentId?: string
  input?: InputEvents
}

export function recordSession(sample: Sample): void {
  const { deviceId, appName, appTitle, timestamp, intervalStart, deviceType, event, input } = sample
  const device = { device_id: deviceId }
  const active = stmts.getActiveSession.get(device) as ActiveSession | undefined
  const gap = active ? timestamp - active.end_time : 0
  if (event === 'close' && (!active || active.app_name !== appName)) return

  // A desktop sample observes the currently focused app. An iOS open starts
  // a fresh interval, even if a previous close notification was missed.
  const recent = active && active.segment_id === (sample.segmentId ?? null) &&
    (intervalStart === undefined ? gap <= active.timeout_sec : active.end_time === intervalStart)
  const continuing = recent && active.app_name === appName && event === undefined
  const counts = { keyboard: input?.keyboard ?? 0, mouse: input?.mouse ?? 0 }
  if (continuing) {
    stmts.updateSession.run({ id: active.id, end_time: timestamp, app_title: appTitle, ...counts })
    return
  }

  if (active) {
    if (intervalStart === undefined && recent && (event === 'close' || active.app_name !== appName)) {
      stmts.updateSession.run({
        id: active.id, end_time: timestamp, app_title: active.app_title, keyboard: 0, mouse: 0,
      })
    }
    stmts.clearActiveSession.run(device)
    stmts.deleteEmptySession.run({ id: active.id })
  }

  if (event === 'close') return
  const { lastInsertRowid } = stmts.insertSession.run({
    ...device,
    app_name: appName,
    app_title: appTitle,
    start_time: intervalStart ?? timestamp,
    end_time: timestamp,
    duration: timestamp - (intervalStart ?? timestamp),
    keyboard_events: counts.keyboard,
    mouse_events: counts.mouse,
  })
  stmts.setActiveSession.run({
    ...device,
    session_id: lastInsertRowid,
    segment_id: sample.segmentId ?? null,
    timeout_sec: deviceType === 'ios' ? IOS_TIMEOUT_SEC : DEFAULT_TIMEOUT_SEC,
  })
}
