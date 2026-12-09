import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'node:crypto'
import type { FocusHistory } from './focus-session'

export interface ActivityWidgetSettings {
  visible: boolean
  pinned: boolean
  compact: boolean
  position?: { x: number; y: number }
}

export interface AppConfig {
  deviceId:          string
  deviceName:        string
  serverUrl:         string
  apiKey:            string
  heartbeatInterval: number
  anthropicApiKey:   string
  aiModel:           string
  aiScreenshotEvery: number
  showBongoCat:      boolean
  privacyPause:     number | 'manual' | null
  activityWidget:    ActivityWidgetSettings
  focus:             FocusHistory
  includeWindowTitle: boolean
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
  showBongoCat:      true,
  privacyPause:     null,
  activityWidget:    { visible: true, pinned: false, compact: false },
  focus:             {},
  includeWindowTitle: false,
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
    config = {
      ...DEFAULT_CONFIG, ...saved,
      activityWidget: { ...DEFAULT_CONFIG.activityWidget, ...saved.activityWidget },
      focus: { ...saved.focus },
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
