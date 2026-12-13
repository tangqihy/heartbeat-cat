import type { ScreenContext } from './ai'

export interface HeartbeatPayload {
  device_id: string
  device_name: string
  device_type: string
  app_name: string
  app_title?: string
  timestamp: number
  sample_id?: string
  interval_start?: number
  segment_id: string
  input_date: string
  input_events: { keyboard: number; mouse: number }
  interaction_minutes?: number[]
  ai_context?: ScreenContext
}

export type SyncProblem = 'retry' | 'unauthorized' | 'unexpected'
export type DeliveryResult = 'accepted' | 'ignored' | 'rejected'

let receiptServer: string | undefined

export async function sendHeartbeat(
  serverUrl: string,
  apiKey: string,
  payload: HeartbeatPayload,
  signal: AbortSignal,
): Promise<DeliveryResult | SyncProblem> {
  const base = serverUrl.replace(/\/+$/, '')
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(8_000)])
  try {
    if (payload.sample_id && receiptServer !== base) {
      const health = await fetch(base + '/health', { cache: 'no-store', redirect: 'error', signal: requestSignal })
      if (health.status >= 500 || health.status === 429) return 'retry'
      if (!health.ok) return 'unexpected'
      const capabilities = await health.json().catch(() => null) as { heartbeat_receipts?: unknown } | null
      if (capabilities?.heartbeat_receipts !== true) return 'unexpected'
      receiptServer = base
    }
    const res = await fetch(base + '/api/heartbeat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: requestSignal,
    })
    if (res.ok) {
      const reply = await res.json().catch(() => null) as { ok?: unknown; result?: unknown; sample_id?: unknown } | null
      if (reply?.ok !== true || (payload.sample_id && reply.sample_id !== payload.sample_id)) {
        receiptServer = undefined
        return 'unexpected'
      }
      switch (reply.result) {
        case 'accepted':
        case 'duplicate':
          return 'accepted'
        case undefined: // Older records might not carry a delivery ID.
          return payload.sample_id ? 'unexpected' : 'accepted'
        case 'erased': return 'ignored'
        case 'stale': return 'rejected'
        default: return 'unexpected'
      }
    }
    if (res.status === 401 || res.status === 403) return 'unauthorized'
    if (res.status === 404 || res.status === 405) {
      receiptServer = undefined
      return 'unexpected'
    }
    if ([400, 413, 422].includes(res.status)) {
      console.warn(`[heartbeat] sample rejected: ${res.status}`)
      return 'rejected'
    }
    return 'retry'
  } catch {
    receiptServer = undefined
    return 'retry'
  }
}
