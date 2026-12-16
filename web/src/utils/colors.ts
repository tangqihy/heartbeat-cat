/** 客户端上报的锁屏应用名，不计入使用时长统计 */
export const LOCK_SCREEN_APP_NAME = 'Screen Locked'

export function isLockScreen(appName: string): boolean {
  const key = (appName || '').trim().toLowerCase()
  return key === LOCK_SCREEN_APP_NAME.toLowerCase() || key === 'lock screen'
}

/** 从使用列表中排除锁屏，返回新数组 */
export function excludeLockScreen<T extends { app_name: string }>(items: T[]): T[] {
  return items.filter((r) => !isLockScreen(r.app_name))
}

// Earth-tone accents shared by the web charts and the desktop activity widget.
const PALETTE = [
  '#cc7962', '#85a37e', '#c49763', '#829ab4', '#af8da9', '#5b948b',
  '#b87778', '#9c9d61', '#b38b71', '#5a8f9e', '#a7738d', '#8b8eae',
]

const colorCache = new Map<string, string>()

export function getAppColor(appName: string): string {
  if (colorCache.has(appName)) return colorCache.get(appName)!
  let hash = 0
  for (let i = 0; i < appName.length; i++) {
    hash = (hash * 31 + appName.charCodeAt(i)) & 0x7fffffff
  }
  const color = PALETTE[hash % PALETTE.length]
  colorCache.set(appName, color)
  return color
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0s'
  const s = Math.floor(seconds)
  if (s < 60) return `${s}s`
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

export function formatTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  return d.toTimeString().slice(0, 5)  // HH:MM
}
