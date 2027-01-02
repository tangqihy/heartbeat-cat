import type { UsageMode } from '../api/client'

export const USAGE_MODES: Record<UsageMode, string> = {
  device_sum: '[[dashboard.sumDevices]]',
  deduplicated: '[[dashboard.countOverlapsOnce]]',
}

export function usageDescription(mode: UsageMode, deviceId: string): string {
  if (deviceId !== 'all') return '[[dashboard.selectedDeviceOnlyExcludingLockTime]]'
  if (mode === 'device_sum') return '[[dashboard.sumActiveAppTimeAcrossDevices]]'
  return '[[dashboard.overlapsCountOnceAssignedLastActivated]]'
}

export function interactionDescription(mode: UsageMode, deviceId: string): string {
  const rule = '[[dashboard.countsCompletedReportedMinutesWithTyping]]'
  if (deviceId !== 'all') return rule
  return rule + (mode === 'deduplicated' ? '[[dashboard.simultaneousInputCountsOncePerMinute]]' : '[[dashboard.interactionMinutesAreSummedAcrossDevices]]')
}

export function localDateKey(timestamp: number): string {
  const day = new Date(timestamp * 1000)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

export function csvScope(deviceId: string, deviceName: string, mode: UsageMode) {
  return [Intl.DateTimeFormat().resolvedOptions().timeZone, deviceId, deviceName, USAGE_MODES[mode]]
}

export const SCOPE_HEADERS = ['[[dashboard.timeZone]]', '[[settings.deviceId]]', '[[dashboard.devices]]', '[[dashboard.countingMethod]]']
export const USAGE_HEADERS = ['[[dashboard.activeSeconds]]', '[[dashboard.keyCount]]', '[[dashboard.clickCount]]']
export const INTERACTION_HEADER = '[[dashboard.interactionMinutes]]'

function csvField(value: string | number): string {
  if (typeof value === 'number') return String(value)
  // Application and device names are external text. Keep them as text when
  // opened in spreadsheet software, even if a name resembles a formula.
  if (value.startsWith('[[')) value = window.catI18n.t(value)
  const safe = /^[\s\uFEFF]*[=+\-@＝＋－＠\t\r\n]/u.test(value) ? "'" + value : value
  return '"' + safe.replace(/"/g, '""') + '"'
}

export function downloadUsageCsv(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const csv = [headers, ...rows].map(row => row.map(csvField).join(',')).join('\r\n') + '\r\n'
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
