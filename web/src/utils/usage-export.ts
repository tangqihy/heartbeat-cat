import type { UsageMode } from '../api/client'

export const USAGE_MODES: Record<UsageMode, string> = {
  device_sum: '逐设备累计',
  deduplicated: '重叠时段去重',
}

export function usageDescription(mode: UsageMode, deviceId: string): string {
  if (deviceId !== 'all') return '仅统计所选设备，锁屏不计入。'
  if (mode === 'device_sum') return '各设备前台时长相加，锁屏不计入。'
  return '重叠时段只计一次，归给最近切到前台的应用。锁屏不计入。'
}

export function interactionDescription(mode: UsageMode, deviceId: string): string {
  const rule = '已上报且结束的分钟内，有键盘、鼠标点击、移动或滚动即计入。'
  if (deviceId !== 'all') return rule
  return rule + (mode === 'deduplicated' ? '同一分钟多台设备有输入时只计一次。' : '各设备的交互分钟相加。')
}

export function localDateKey(timestamp: number): string {
  const day = new Date(timestamp * 1000)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}

export function csvScope(deviceId: string, deviceName: string, mode: UsageMode) {
  return [Intl.DateTimeFormat().resolvedOptions().timeZone, deviceId, deviceName, USAGE_MODES[mode]]
}

export const SCOPE_HEADERS = ['统计时区', '设备 ID', '设备', '统计口径']
export const USAGE_HEADERS = ['前台时长（秒）', '键盘次数', '鼠标次数']
export const INTERACTION_HEADER = '交互时长（分钟）'

function csvField(value: string | number): string {
  if (typeof value === 'number') return String(value)
  // Application and device names are external text. Keep them as text when
  // opened in spreadsheet software, even if a name resembles a formula.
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
