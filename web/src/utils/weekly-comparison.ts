import type { AppClassification, WeeklyComparison, WeeklyEntry } from '../api/client'
import { shiftDay } from './local-day'

export const WEEKDAYS = ['[[dashboard.mon]]', '[[dashboard.tue]]', '[[dashboard.wed]]', '[[dashboard.thu]]', '[[dashboard.fri]]', '[[dashboard.sat]]', '[[dashboard.sun]]']

export function monday(now = new Date()): Date {
  return shiftDay(now, -((now.getDay() + 6) % 7))
}

const seconds = (date: Date) => Math.floor(date.getTime() / 1000)

export function comparisonWindow(start: Date, now: Date) {
  const bounds = Array.from({ length: 8 }, (_, day) => seconds(shiftDay(start, day)))
  const previousBounds = Array.from({ length: 8 }, (_, day) => seconds(shiftDay(start, day - 7)))
  const until = Math.min(seconds(now), bounds[7])
  let previousUntil = previousBounds[7]
  if (until < bounds[7]) {
    const day = (now.getDay() + 6) % 7
    const previousDay = shiftDay(start, day - 7)
    previousDay.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), 0)
    // A DST change can make a local hour nonexistent. Keep the matched cutoff
    // within the corresponding weekday, even if the clock normalizes forward.
    const matched = seconds(previousDay)
    previousUntil = until === bounds[day]
      ? previousBounds[day]
      : Math.max(previousBounds[day] + 1, Math.min(matched, previousBounds[day + 1]))
  }
  return { bounds, previousBounds, until, previousUntil }
}

interface Totals {
  current: number
  previous: number
}
export interface ComparedApp extends AppClassification, Totals {}

function add(map: Map<string | null, Totals>, key: string | null, period: keyof Totals, seconds: number) {
  const total = map.get(key) ?? { current: 0, previous: 0 }
  total[period] += seconds
  map.set(key, total)
}

export function summarizeWeek(report: WeeklyComparison, workdays: boolean) {
  const byName = new Map(report.applications.map(application => [application.app_name, application]))
  const apps = new Map<string, ComparedApp>()
  const categories = new Map<string | null, Totals>()
  const days = WEEKDAYS.slice(0, workdays ? 5 : 7).map(name => ({ name, current: 0, previous: 0 }))
  const totals = { current: 0, previous: 0 }
  const groups = [
    ['current', report.current],
    ['previous', report.previous],
  ] as const satisfies ReadonlyArray<readonly [keyof Totals, WeeklyEntry[]]>

  for (const [period, entries] of groups) {
    for (const entry of entries) {
      const day = days[entry.day_index]
      const app = byName.get(entry.app_name)
      if (!day || !app) continue
      const duration = entry.total_duration
      day[period] += duration
      totals[period] += duration
      add(categories, app.category, period, duration)
      const combined = apps.get(app.key) ?? { ...app, current: 0, previous: 0 }
      combined[period] += duration
      apps.set(app.key, combined)
    }
  }

  return {
    totals, days,
    apps: [...apps.values()].sort((a, b) => b.current - a.current || b.previous - a.previous || a.app_name.localeCompare(b.app_name)),
    categories: [...categories].map(([key, total]) => ({ key, ...total }))
      .sort((a, b) => b.current - a.current || b.previous - a.previous),
  }
}
