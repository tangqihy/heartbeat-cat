export interface ActivitySession {
  device_id: string
  app_name: string
  start_time: number
  end_time: number
  keyboard_events: number
  mouse_events: number
}

const LOCK_APPS = new Set(['screen locked', 'lock screen', 'loginwindow', 'logonui', 'lockapp'])

export function isLockScreenApp(name: string): boolean {
  return LOCK_APPS.has(name.trim().toLowerCase())
}

export function localDateKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function activityDay(now: Date) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return {
    start: Math.floor(midnight.getTime() / 1000),
    end: Math.floor(tomorrow.getTime() / 1000),
  }
}

function* foregroundIntervals(sessions: ActivitySession[], deviceId: string, start: number, end: number) {
  for (const session of sessions) {
    if (session.device_id !== deviceId || isLockScreenApp(session.app_name)) continue
    const from = Math.max(start, session.start_time)
    const to = Math.min(end, session.end_time)
    if (to > from) yield { session, from, to }
  }
}

function rankApplications(applications: Map<string, number>): Array<[string, number]> {
  return [...applications].sort((a, b) => b[1] - a[1])
}

export function summarizeForeground(sessions: ActivitySession[], deviceId: string, start: number, end: number) {
  const applications = new Map<string, number>()
  let seconds = 0
  for (const { session, from, to } of foregroundIntervals(sessions, deviceId, start, end)) {
    const duration = to - from
    applications.set(session.app_name, (applications.get(session.app_name) ?? 0) + duration)
    seconds += duration
  }
  return { seconds, apps: rankApplications(applications) }
}

export function summarizeActivity(sessions: ActivitySession[], deviceId: string, now: Date) {
  const { start, end } = activityDay(now)
  const observedUntil = Math.floor(now.getTime() / 1000)
  const hours = Array.from({ length: 24 }, () => 0)
  const applications = new Map<string, number>()
  let total = 0
  let keyboard = 0
  let mouse = 0

  for (const { session, from, to } of foregroundIntervals(sessions, deviceId, start, Math.min(end, observedUntil))) {
    const duration = to - from
    applications.set(session.app_name, (applications.get(session.app_name) ?? 0) + duration)
    total += duration
    const countInRange = (count: number) => {
      const length = session.end_time - session.start_time
      return Math.floor(count * ((to - session.start_time) / length))
        - Math.floor(count * ((from - session.start_time) / length))
    }
    keyboard += countInRange(session.keyboard_events)
    mouse += countInRange(session.mouse_events)

    // Group by displayed local hour. A repeated hour on a clock-change day
    // contributes to the same bucket as its first occurrence.
    for (let at = from; at < to;) {
      const clock = new Date(at * 1000)
      const next = Math.min(to, at + 3600 - clock.getMinutes() * 60 - clock.getSeconds())
      hours[clock.getHours()] += next - at
      at = next
    }
  }

  return {
    total,
    keyboard,
    mouse,
    hours,
    topApps: rankApplications(applications).slice(0, 3),
  }
}
