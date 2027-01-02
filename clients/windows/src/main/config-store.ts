import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'node:crypto'
import type { FocusHistory } from './focus-session'
import { addFocusTime, EMPTY_ROUTINE, type CatRoutine } from './cat-routine'

const codeFormat = require('../../src/renderer/bongo-cat/face-code.js')
export function checkedFaceCode(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  try { return codeFormat.encode(codeFormat.decode(value)) } catch { return }
}

export type OverlayPosition = Electron.Point & {
  width?: number
  height?: number
  displayId?: number
  area?: Electron.Rectangle
}

export interface ActivityWidgetSettings {
  visible: boolean
  pinned: boolean
  compact: boolean
  position?: OverlayPosition
}

const BUILTIN_CATS = ['golden', 'bobtail', 'ragdoll', 'british', 'luna', 'maine'] as const
export function isBuiltinCat(value: unknown): value is typeof BUILTIN_CATS[number] {
  return BUILTIN_CATS.some(cat => cat === value)
}
const CAT_APPEARANCES = [...BUILTIN_CATS, 'custom', 'studio', 'classic'] as const
export type CatAppearance = typeof CAT_APPEARANCES[number]

export function isCatAppearance(value: unknown): value is CatAppearance {
  return CAT_APPEARANCES.some(appearance => appearance === value)
}

export const scaleOptions = [50, 65, 80, 100, 125]
export const catScaleOptions = [...scaleOptions, 150, 175, 200]
export interface FloatingSettings {
  position?: OverlayPosition
  catOnly: boolean
  clickThrough: boolean
  catScale: number
  widgetScale: number
}

export interface AppConfig {
  language?: 'system' | 'zh' | 'en' | 'ja' | 'ko'
  floating: FloatingSettings
  deviceId:          string
  deviceName:        string
  serverUrl:         string
  managedLocal?:     boolean
  agentNotifications?: boolean
  apiKey:            string
  heartbeatInterval: number
  showBongoCat:      boolean
  catAppearance:    CatAppearance
  faceCode?:        string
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

export function loadConfig(localDevelopment = false): AppConfig {
  const managedLocal = localDevelopment || (app.isPackaged && ['win32', 'darwin'].includes(process.platform))
  try {
    const p = configPath()
    if (!fs.existsSync(p)) return saveConfig({ managedLocal })
    const raw = fs.readFileSync(p, 'utf-8')
    const saved = JSON.parse(raw) as Partial<AppConfig>
    // Do not expose retired screenshot credentials to a renderer.
    for (const key of ['anthropicApiKey', 'aiModel', 'aiScreenshotEvery']) Reflect.deleteProperty(saved, key)
    const validDeviceId = typeof saved.deviceId === 'string' && !!saved.deviceId.trim() && saved.deviceId.length <= 200
    const prior = saved.focus?.latest
    const routine = saved.routine ?? {
      ...EMPTY_ROUTINE,
      focusByDay: prior ? addFocusTime({}, prior.startedAt, prior.finishedAt) : {},
    }
    const faceCode = checkedFaceCode(saved.faceCode)
    config = {
      ...DEFAULT_CONFIG, ...saved,
      deviceId: validDeviceId ? saved.deviceId! : DEFAULT_CONFIG.deviceId,
      managedLocal: saved.managedLocal === true,
      ...(saved.managedLocal ? { serverUrl: DEFAULT_CONFIG.serverUrl, apiKey: '' } : {}),
      floating: {
        catOnly: saved.floating?.catOnly === true,
        clickThrough: saved.floating?.clickThrough === true,
        position: Number.isSafeInteger(saved.floating?.position?.x) && Number.isSafeInteger(saved.floating?.position?.y)
          ? saved.floating?.position : undefined,
        catScale: saved.floating && catScaleOptions.includes(saved.floating.catScale) ? saved.floating.catScale : 100,
        widgetScale: saved.floating && scaleOptions.includes(saved.floating.widgetScale) ? saved.floating.widgetScale : 100,
      },
      faceCode,
      catAppearance: isCatAppearance(saved.catAppearance) &&
        (saved.catAppearance !== 'studio' || faceCode) ? saved.catAppearance : DEFAULT_CONFIG.catAppearance,
      pixelScarf: saved.pixelScarf === true,
      developerMode: saved.developerMode === true,
      activityWidget: { ...DEFAULT_CONFIG.activityWidget, ...saved.activityWidget },
      focus: { ...saved.focus },
      routine,
    }
    // Legacy partial profiles must keep their queue identity even if first
    // registration is offline and no other setting gets written before exit.
    if (!validDeviceId) {
      try { saveConfig({}) } catch (error) {
        console.warn('[config] could not persist device ID:', (error as Error).message)
      }
    }
  } catch (err) {
    console.error('[config] failed to load:', (err as Error).message)
    config = { ...DEFAULT_CONFIG, managedLocal }
  }
  return config
}

let notifySaved: (() => void) | undefined
export function onConfigSaved(callback: () => void) { notifySaved = callback }

export function saveConfig(partial: Partial<AppConfig>): AppConfig {
  const updated = { ...config, ...partial }
  if (updated.managedLocal) {
    updated.serverUrl = DEFAULT_CONFIG.serverUrl
    updated.apiKey = ''
  }
  const p = configPath()
  const temp = `${p}.tmp`
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(temp, JSON.stringify(updated, null, 2), { encoding: 'utf-8', mode: 0o600 })
  fs.renameSync(temp, p)
  config = updated
  notifySaved?.()
  return config
}

export function getConfig(): AppConfig {
  return config
}

export function deviceSource(cfg: Pick<AppConfig, 'serverUrl' | 'deviceId' | 'managedLocal'>): string {
  // Keep the original local queue identity across upgrades.
  return JSON.stringify([cfg.managedLocal ? 'local:desktop' : cfg.serverUrl.replace(/\/+$/, ''), cfg.deviceId])
}
