import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'node:crypto'
import type { FocusHistory } from './focus-session'
import { addFocusTime, EMPTY_ROUTINE, type CatRoutine } from './cat-routine'

export interface ActivityWidgetSettings {
  visible: boolean
  pinned: boolean
  compact: boolean
  position?: { x: number; y: number }
}

const CAT_APPEARANCES = ['golden', 'bobtail', 'custom', 'classic'] as const
export type CatAppearance = typeof CAT_APPEARANCES[number]

export function isCatAppearance(value: unknown): value is CatAppearance {
  return CAT_APPEARANCES.some(appearance => appearance === value)
}

export const scaleOptions = [50, 65, 80, 100, 125]
export interface FloatingSettings {
  catOnly: boolean
  clickThrough: boolean
  catScale: number
  widgetScale: number
}

export interface AppConfig {
  floating: FloatingSettings
  deviceId:          string
  deviceName:        string
  serverUrl:         string
  apiKey:            string
  heartbeatInterval: number
  anthropicApiKey:   string
  aiModel:           string
  aiScreenshotEvery: number
  showBongoCat:      boolean
  catAppearance:    CatAppearance
  pixelScarf:       boolean
  privacyPause:     number | 'manual' | null
  activityWidget:    ActivityWidgetSettings
  focus:             FocusHistory
  routine:           CatRoutine
  includeWindowTitle: boolean
  developerMode:     boolean
  userId:            string
  friendCode:        string
}

const DEFAULT_CONFIG: AppConfig = {
  deviceId:          `desktop-${randomUUID()}`,
  deviceName:        process.platform === 'darwin' ? 'Mac' : 'Windows PC',
  serverUrl:         'http://127.0.0.1:3000',
  apiKey:            '',
  heartbeatInterval: 10,
  anthropicApiKey:   '',
  aiModel:           'claude-haiku-4-5-20251001',
  aiScreenshotEvery: 6,
  floating: { catOnly: false, clickThrough: false, catScale: 100, widgetScale: 100 },
  showBongoCat:      true,
  catAppearance:    'golden',
  pixelScarf:       false,
  privacyPause:     null,
  activityWidget:    { visible: true, pinned: false, compact: false },
  focus:             {},
  routine:           EMPTY_ROUTINE,
  includeWindowTitle: false,
  developerMode:     false,
  userId:            '',
  friendCode:        '',
}

let config: AppConfig = { ...DEFAULT_CONFIG }

function configPath(): string {
  return path.join(app.getPath('userData'), 'config.json')
}

export function loadConfig(): AppConfig {
  try {
    const p = configPath()
    if (!fs.existsSync(p)) return saveConfig({})
    const raw = fs.readFileSync(p, 'utf-8')
    const saved = JSON.parse(raw) as Partial<AppConfig>
    const prior = saved.focus?.latest
    const routine = saved.routine ?? {
      ...EMPTY_ROUTINE,
      focusByDay: prior ? addFocusTime({}, prior.startedAt, prior.finishedAt) : {},
    }
    config = {
      ...DEFAULT_CONFIG, ...saved,
      floating: {
        catOnly: saved.floating?.catOnly === true,
        clickThrough: saved.floating?.clickThrough === true,
        catScale: saved.floating && scaleOptions.includes(saved.floating.catScale) ? saved.floating.catScale : 100,
        widgetScale: saved.floating && scaleOptions.includes(saved.floating.widgetScale) ? saved.floating.widgetScale : 100,
      },
      catAppearance: isCatAppearance(saved.catAppearance) ? saved.catAppearance : DEFAULT_CONFIG.catAppearance,
      pixelScarf: saved.pixelScarf === true,
      developerMode: saved.developerMode === true,
      activityWidget: { ...DEFAULT_CONFIG.activityWidget, ...saved.activityWidget },
      focus: { ...saved.focus },
      routine,
    }
  } catch (err) {
    console.error('[config] failed to load:', (err as Error).message)
    config = { ...DEFAULT_CONFIG }
  }
  return config
}

export function saveConfig(partial: Partial<AppConfig>): AppConfig {
  const updated = { ...config, ...partial }
  const p = configPath()
  const temp = `${p}.tmp`
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(temp, JSON.stringify(updated, null, 2), { encoding: 'utf-8', mode: 0o600 })
  fs.renameSync(temp, p)
  config = updated
  return config
}

export function getConfig(): AppConfig {
  return config
}

export function deviceSource(cfg: Pick<AppConfig, 'serverUrl' | 'deviceId'>): string {
  return JSON.stringify([cfg.serverUrl.replace(/\/+$/, ''), cfg.deviceId])
}
