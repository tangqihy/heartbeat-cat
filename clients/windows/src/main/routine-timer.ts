import { powerMonitor } from 'electron'
import { advanceRoutine, routineView, type CatFeedback, type RoutineAction } from './cat-routine'
import { getConfig, saveConfig } from './config-store'

type RoutineView = ReturnType<typeof routineView>
let onChange: (view: RoutineView) => void = () => {}
let onFeedback: (event: CatFeedback) => void = () => {}
let schedule: (() => void) | undefined
let lastView = ''

export function updateRoutine(action?: RoutineAction): RoutineView {
  const cfg = getConfig()
  const now = Date.now()
  const result = advanceRoutine(cfg.focus, cfg.routine, now, action)
  if (result.focus !== cfg.focus || result.routine !== cfg.routine) {
    saveConfig({ focus: result.focus, routine: result.routine })
  }

  const view = routineView(result.focus, result.routine, now)
  const serialized = JSON.stringify(view)
  if (serialized !== lastView) {
    lastView = serialized
    onChange(view)
  }
  for (const event of result.feedback) onFeedback(event)
  if (action) schedule?.()
  return view
}

export function startRoutineTimer(
  changed: (view: RoutineView) => void,
  feedback: (event: CatFeedback) => void,
): () => void {
  let timer: ReturnType<typeof setTimeout>
  // The renderer owns the seconds display. Recheck idle goals only at minute
  // boundaries, but keep the existing 1 s precision during a focus or rest.
  function nextTick() {
    clearTimeout(timer)
    const { focus, routine } = getConfig()
    const now = Date.now()
    const end = focus.active?.endsAt ?? routine.rest?.endsAt
    const delay = end && end > now ? Math.min(1000, end - now) : 60000 - now % 60000
    timer = setTimeout(update, delay)
  }
  schedule = nextTick
  onChange = changed
  onFeedback = feedback
  lastView = ''
  function update() {
    try {
      updateRoutine()
    } catch (error) {
      console.warn('[routine] could not update:', (error as Error).message)
    }
    nextTick()
  }
  // Let the windows initialize before replaying a transition from a persisted timer.
  timer = setTimeout(update, 350)
  powerMonitor.on('resume', update)
  return () => {
    powerMonitor.off('resume', update)
    schedule = undefined
    clearTimeout(timer)
    onChange = () => {}
    onFeedback = () => {}
  }
}
