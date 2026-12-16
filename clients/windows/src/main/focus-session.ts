import { summarizeForeground, type ActivitySession } from './activity-snapshot'

export const FOCUS_MINUTES = [15, 25, 50] as const
export type FocusMinutes = typeof FOCUS_MINUTES[number]

interface FocusRun {
  startedAt: number
  endsAt: number
  source: string
  deviceName: string
}

interface FinishedFocus extends FocusRun {
  finishedAt: number
}

export interface FocusHistory {
  active?: FocusRun
  latest?: FinishedFocus
}

export function isFocusMinutes(value: unknown): value is FocusMinutes {
  return FOCUS_MINUTES.some(minutes => minutes === value)
}

export function finishFocus(history: FocusHistory, now: number): FocusHistory {
  const run = history.active
  if (!run) return history
  return {
    latest: { ...run, finishedAt: Math.max(run.startedAt, Math.min(now, run.endsAt)) },
  }
}

export function settleFocus(history: FocusHistory, now: number): FocusHistory {
  return history.active && now >= history.active.endsAt ? finishFocus(history, now) : history
}

export function summarizeFocus(run: FinishedFocus, sessions: ActivitySession[], deviceId: string) {
  const range = focusRange(run)
  const { seconds, apps } = summarizeForeground(sessions, deviceId, range.start, range.end)
  return { seconds, apps: apps.slice(0, 5) }
}

export function focusRange(run: FinishedFocus) {
  return { start: Math.ceil(run.startedAt / 1000), end: Math.floor(run.finishedAt / 1000) }
}
