import type { Session } from './session'

export type UsageMode = 'device_sum' | 'deduplicated'

interface UsageRow {
  app_name: string
  total_duration: number
  total_keyboard: number
  total_mouse: number
}

function clipSession(session: Session, start: number, end: number): Session | undefined {
  const from = Math.max(start, session.start_time)
  const to = Math.min(end, session.end_time)
  if (from >= to) return undefined

  // Allocate stored interval counts with cumulative rounding so neighboring
  // report ranges account for each recorded input once.
  const allocate = (count: number) =>
    Math.floor(count * ((to - session.start_time) / session.duration))
    - Math.floor(count * ((from - session.start_time) / session.duration))
  return {
    ...session,
    start_time: from,
    end_time: to,
    duration: to - from,
    keyboard_events: allocate(session.keyboard_events),
    mouse_events: allocate(session.mouse_events),
  }
}

export function clip(sessions: Session[], start: number, end: number): Session[] {
  return sessions.flatMap(session => {
    const clipped = clipSession(session, start, end)
    return clipped ? [clipped] : []
  })
}

function accumulate(apps: Map<string, UsageRow>, row: Session, duration: number): UsageRow {
  const result = apps.get(row.app_name) ?? {
    app_name: row.app_name, total_duration: 0, total_keyboard: 0, total_mouse: 0,
  }
  result.total_duration += duration
  result.total_keyboard += row.keyboard_events
  result.total_mouse += row.mouse_events
  apps.set(row.app_name, result)
  return result
}

function sorted(apps: Map<string, UsageRow>): UsageRow[] {
  return [...apps.values()].sort((a, b) => b.total_duration - a.total_duration)
}

export function aggregate(sessions: Session[]): UsageRow[] {
  const apps = new Map<string, UsageRow>()
  for (const session of sessions) accumulate(apps, session, session.duration)
  return sorted(apps)
}

interface Span {
  source: Session
  app: UsageRow
}

function takesPriority(candidate: Session, current: Session): boolean {
  if (candidate.start_time !== current.start_time) return candidate.start_time > current.start_time
  if (candidate.device_id !== current.device_id) return candidate.device_id < current.device_id
  return candidate.app_name < current.app_name
}

export function summarizeRange(sessions: Session[], start: number, end: number, mode: UsageMode): UsageRow[] {
  if (mode === 'device_sum') return aggregate(clip(sessions, start, end))

  const apps = new Map<string, UsageRow>()
  const edges: Array<{ at: number; span: Span; entering: boolean }> = []
  for (const source of sessions) {
    const row = clipSession(source, start, end)
    if (!row) continue
    const span = { source, app: accumulate(apps, row, 0) }
    edges.push({ at: row.start_time, span, entering: true }, { at: row.end_time, span, entering: false })
  }
  edges.sort((a, b) => a.at - b.at)

  const active = new Set<Span>()
  let last = start
  let winner: Span | undefined
  for (let index = 0; index < edges.length;) {
    const at = edges[index].at
    if (winner) winner.app.total_duration += at - last

    // Process a shared boundary together, then resolve the next half-open interval.
    while (index < edges.length && edges[index].at === at) {
      const { span, entering } = edges[index++]
      if (entering) active.add(span)
      else active.delete(span)
    }
    winner = undefined
    for (const span of active) {
      if (!winner || takesPriority(span.source, winner.source)) winner = span
    }
    last = at
  }

  return sorted(apps).filter(row => row.total_duration || row.total_keyboard || row.total_mouse)
}
