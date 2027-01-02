import { isBuiltinCat, catScaleOptions, scaleOptions, type AppConfig } from './config-store'
import { validGoal } from './cat-routine'

function point(p?: { x: number; y: number }) {
  return p && Number.isSafeInteger(p.x) && Number.isSafeInteger(p.y) ? { x: p.x, y: p.y } : undefined
}

// Both directions use an explicit list. A config object may contain credentials.
export function steamSettings(cfg: AppConfig) {
  const { floating: f, activityWidget: w } = cfg
  return {
    cat: isBuiltinCat(cfg.catAppearance) ? cfg.catAppearance : undefined,
    scarf: cfg.pixelScarf === true,
    catOnly: f.catOnly === true,
    catScale: f.catScale, widgetScale: f.widgetScale,
    catPosition: point(f.position), widgetPosition: point(w.position),
    compact: w.compact === true, pinned: w.pinned === true,
    goal: cfg.routine.dailyGoalMinutes,
  }
}

export function restoreSettings(cfg: AppConfig, s: ReturnType<typeof steamSettings>): Partial<AppConfig> {
  if (!catScaleOptions.includes(s.catScale) || !scaleOptions.includes(s.widgetScale) || !validGoal(s.goal)) {
    throw Error('Invalid Steam preferences')
  }
  return {
    catAppearance: cfg.catAppearance !== 'custom' && cfg.catAppearance !== 'studio' && isBuiltinCat(s.cat) ? s.cat : cfg.catAppearance,
    pixelScarf: s.scarf === true,
    floating: { ...cfg.floating, catOnly: s.catOnly === true, catScale: s.catScale, widgetScale: s.widgetScale, position: point(s.catPosition) },
    activityWidget: { ...cfg.activityWidget, compact: s.compact === true, pinned: s.pinned === true, position: point(s.widgetPosition) },
    routine: { ...cfg.routine, dailyGoalMinutes: s.goal },
  }
}
