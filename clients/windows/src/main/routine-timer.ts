import { advanceRoutine, routineView, type CatFeedback, type RoutineAction } from './cat-routine'
import { getConfig, saveConfig } from './config-store'

type RoutineView = ReturnType<typeof routineView>
let onChange: (view: RoutineView) => void = () => {}
let onFeedback: (event: CatFeedback) => void = () => {}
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
  return view
}

export function startRoutineTimer(
  changed: (view: RoutineView) => void,
  feedback: (event: CatFeedback) => void,
): () => void {
  onChange = changed
  onFeedback = feedback
  lastView = ''
  const update = () => {
    try {
      updateRoutine()
    } catch (error) {
      console.warn('[routine] could not update:', (error as Error).message)
    }
  }
  // Let the windows initialize before replaying a transition from a persisted timer.
  const first = setTimeout(update, 350)
  const timer = setInterval(update, 1000)
  return () => {
    clearTimeout(first)
    clearInterval(timer)
    onChange = () => {}
    onFeedback = () => {}
  }
}
