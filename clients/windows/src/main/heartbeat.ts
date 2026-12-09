import type { ScreenContext } from './ai'

export interface HeartbeatPayload {
  device_id: string
  device_name: string
  device_type: string
  app_name: string
  app_title?: string
  timestamp: number
  segment_id: string
  input_date: string
  input_events: { keyboard: number; mouse: number }
  interaction_minutes?: number[]
  ai_context?: ScreenContext
}

export async function sendHeartbeat(
  serverUrl: string,
  apiKey: string,
  payload: HeartbeatPayload,
  signal: AbortSignal,
): Promise<'accepted' | 'retry' | 'rejected'> {
  try {
    const res = await fetch(`${serverUrl.replace(/\/+$/, '')}/api/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    })
    if (res.ok) return 'accepted'
    if ([400, 413, 422].includes(res.status)) {
      console.warn(`[heartbeat] sample rejected: ${res.status}`)
      return 'rejected'
    }
    return 'retry'
  } catch {
    return 'retry'
  }
}
