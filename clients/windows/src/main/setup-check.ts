import { systemPreferences } from 'electron'
import { isInputHookReady } from './input'

export async function checkSetup(serverUrl: string, apiKey: string, deviceId: string) {
  const permission = process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)
    ? 'permission-needed'
    : isInputHookReady() ? 'ready' : 'input-unavailable'
  try {
    const url = new URL(serverUrl.trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      return { server: 'invalid-url', permission }
    }
    const base = url.href.replace(/\/+$/, '')
    const headers = apiKey.trim() ? { Authorization: `Bearer ${apiKey.trim()}` } : undefined
    const get = (route: string) => fetch(base + route, { headers, redirect: 'error', signal: AbortSignal.timeout(4000) })
    const health = await get('/health')
    if (!health.ok || !(await health.json()).ok) return { server: 'unexpected', permission }

    const response = await get('/api/devices')
    if (response.status === 401 || response.status === 403) return { server: 'invalid-key', permission }
    if (!response.ok) return { server: 'unexpected', permission }
    const devices: unknown = await response.json()
    if (!Array.isArray(devices)) return { server: 'unexpected', permission }
    const device = devices.find(row => row?.id === deviceId.trim())
    return { server: 'ready', permission, lastSeen: Number(device?.last_seen) || 0 }
  } catch (error) {
    return { server: error instanceof TypeError && !URL.canParse(serverUrl.trim()) ? 'invalid-url' : 'offline', permission }
  }
}
