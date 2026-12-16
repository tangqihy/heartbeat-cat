import { creditOuting } from './outing'
import { stmts } from '../db/index'
import type { UsageMode } from './usage-report'

export const MINUTE_SECONDS = 60
export const INPUT_MINUTE_LOOKBACK = 5 * MINUTE_SECONDS

export function minuteFloor(timestamp: number): number {
  return Math.floor(timestamp / MINUTE_SECONDS) * MINUTE_SECONDS
}

interface ObservedMinute {
  minute_start: number
  had_input: number
}

export function recordInputMinutes(deviceId: string, timestamp: number, minutes: number[], intervalStart?: number): void {
  const device = { device_id: deviceId }
  const firstMinute = minuteFloor(intervalStart ?? timestamp)
  const end = intervalStart === undefined ? firstMinute + MINUTE_SECONDS : timestamp
  for (let minute = firstMinute; minute < end; minute += MINUTE_SECONDS) {
    if (!stmts.findDeletedActivity.get({ ...device, timestamp: minute })) {
      stmts.recordInteractionMinute.run({ ...device, minute_start: minute, had_input: 0 })
    }
  }
  for (const minute of minutes) {
    if (!stmts.findDeletedActivity.get({ ...device, timestamp: minute })) {
      const result = stmts.recordInteractionMinute.run({ ...device, minute_start: minute, had_input: 1 })
      if (result.changes) creditOuting(deviceId,minute)
    }
  }
}

export function readInteractionMinutes(start: number, end: number, deviceId?: string): ObservedMinute[] {
  const range = { start, end: minuteFloor(end) }
  const rows = deviceId && deviceId !== 'all'
    ? stmts.readDeviceInteractionMinutes.all({ ...range, device_id: deviceId })
    : stmts.readInteractionMinutes.all(range)
  return rows as ObservedMinute[]
}

/** null means no compatible client reported observations in this range. */
export function interactionTotal(rows: ObservedMinute[], start: number, end: number, mode: UsageMode): number | null {
  const cutoff = minuteFloor(end)
  const observed = rows.filter(row => row.minute_start >= start && row.minute_start < cutoff)
  if (!observed.length) return null
  const active = observed.filter(row => row.had_input)
  return mode === 'device_sum' ? active.length : new Set(active.map(row => row.minute_start)).size
}

export function interactionWeek(rows: ObservedMinute[], bounds: number[], until: number, mode: UsageMode): Array<number | null> {
  return bounds.slice(0, 7).map((start, day) => interactionTotal(rows, start, Math.min(until, bounds[day + 1]), mode))
}
