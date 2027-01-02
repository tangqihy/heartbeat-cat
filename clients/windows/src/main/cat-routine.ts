import { activityDay, localDateKey } from './activity-snapshot'
import { finishFocus, settleFocus, type FocusHistory, type FocusMinutes } from './focus-session'

const MINUTE = 60_000
const REST_DURATION = 5 * MINUTE

interface RestPeriod {
  startedAt: number
  endsAt: number
}

export interface CatRoutine {
  dailyGoalMinutes: number | null
  focusByDay: Record<string, number>
  celebratedDays: string[]
  rest?: RestPeriod
}

export type CatFeedback = 'focus-finished' | 'goal-reached' | 'rest-started' | 'rest-finished'

export const CAT_MESSAGES: Record<CatFeedback, { title: string; body: string }> = {
  'focus-finished': { title: '[[focus.focusComplete]]', body: '[[focus.niceWorkPawFiveFromCat]]' },
  'goal-reached': { title: '[[focus.dailyGoalReached]]', body: '[[focus.youDidCatIsCelebratingWith]]' },
  'rest-started': { title: '[[focus.takeBreak]]', body: '[[focus.fiveMinutesOffCatWillNap]]' },
  'rest-finished': { title: '[[focus.breakOver]]', body: '[[focus.oneBigStretchReadyWhenYou]]' },
}

export const EMPTY_ROUTINE: CatRoutine = { dailyGoalMinutes: null, focusByDay: {}, celebratedDays: [] }

export type RoutineAction =
  | { type: 'start-focus'; minutes: FocusMinutes; source: string; deviceName: string }
  | { type: 'finish-focus'; startedAt: unknown }
  | { type: 'set-goal'; minutes: number | null }
  | { type: 'start-rest' }
  | { type: 'finish-rest' }

export function validGoal(value: unknown): value is number | null {
  return value === null || typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1440
}

export function addFocusTime(history: Record<string, number>, start: number, end: number): Record<string, number> {
  const result = { ...history }
  for (let at = start; at < end;) {
    const day = new Date(at)
    const key = localDateKey(day)
    const next = Math.min(activityDay(day).end * 1000, end)
    result[key] = (result[key] ?? 0) + next - at
    at = next
  }
  return result
}

function todayFocus(focus: FocusHistory, routine: CatRoutine, now: number): number {
  const date = new Date(now)
  const tracked = routine.focusByDay[localDateKey(date)] ?? 0
  const active = focus.active
  if (!active) return tracked
  const todayStart = activityDay(date).start * 1000
  return tracked + Math.max(0, Math.min(now, active.endsAt) - Math.max(todayStart, active.startedAt))
}

export function advanceRoutine(previousFocus: FocusHistory, previousRoutine: CatRoutine, now: number, action?: RoutineAction) {
  let focus = settleFocus(previousFocus, now)
  let routine = previousRoutine
  const feedback: CatFeedback[] = []

  if (action?.type === 'finish-focus' && focus.active && focus.active.startedAt === action.startedAt) {
    focus = finishFocus(focus, now)
  }
  if (focus !== previousFocus && focus.latest) {
    const { startedAt, finishedAt } = focus.latest
    routine = { ...routine, focusByDay: addFocusTime(routine.focusByDay, startedAt, finishedAt) }
    feedback.push('focus-finished')
  }
  if (routine.rest && (now >= routine.rest.endsAt || action?.type === 'finish-rest')) {
    routine = { ...routine, rest: undefined }
    feedback.push('rest-finished')
  }
  if (action?.type === 'start-focus' && !focus.active && !routine.rest) {
    const { minutes, source, deviceName } = action
    focus = { ...focus, active: { startedAt: now, endsAt: now + minutes * MINUTE, source, deviceName } }
  }
  if (action?.type === 'start-rest' && !focus.active && !routine.rest) {
    routine = { ...routine, rest: { startedAt: now, endsAt: now + REST_DURATION } }
    feedback.push('rest-started')
  }
  if (action?.type === 'set-goal' && action.minutes !== routine.dailyGoalMinutes) {
    routine = { ...routine, dailyGoalMinutes: action.minutes }
  }

  const day = localDateKey(new Date(now))
  const goal = routine.dailyGoalMinutes
  const achieved = goal !== null && todayFocus(focus, routine, now) >= goal * MINUTE
  if (achieved && !routine.celebratedDays.includes(day)) {
    routine = { ...routine, celebratedDays: [...routine.celebratedDays, day] }
    feedback.push('goal-reached')
  }
  return { focus, routine, feedback }
}

export function routineView(focus: FocusHistory, routine: CatRoutine, now: number) {
  const run = focus.active
  const latest = focus.latest
  return {
    active: run && { startedAt: run.startedAt, endsAt: run.endsAt },
    latest: latest && {
      startedAt: latest.startedAt, endsAt: latest.endsAt, finishedAt: latest.finishedAt, deviceName: latest.deviceName,
    },
    goal: { minutes: routine.dailyGoalMinutes, focused: Math.floor(todayFocus(focus, routine, now) / MINUTE) },
    rest: routine.rest,
  }
}
