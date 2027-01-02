import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { getConfig, saveConfig, onConfigSaved } from './config-store'
import { restoreSettings, steamSettings } from './steam-settings'

interface SteamClient {
  utils: { getAppId(): number }
  localplayer: { getSteamId(): { steamId64: bigint; accountId: number }; getName(): string }
  cloud: { isEnabledForAccount(): boolean; isEnabledForApp(): boolean }
  achievement: { activate(id: string): boolean; isActivated(id: string): boolean }
  stats: { store(): boolean }
}
interface Progress {
  items: Record<string, number>
  equipped: Record<string, string>
  skills: Record<string, number>
  level: number
  achievements: string[]
}
interface LocalState {
  badges: string[]
  lastFile?: string
  focusDay?: number
  streak?: number
}

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
function atomicWrite(file: string, data: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', data, 'utf8')
  fs.renameSync(file + '.tmp', file)
}

let status: { account: string; cloud: string } | undefined
let client: SteamClient | undefined
let account = ''
let stateFile = ''
let cloudFile = ''
let state: LocalState = { badges: [] }
let incoming: { progress: Progress; badges: string[]; settings: ReturnType<typeof restoreSettings> } | undefined
let lastLocal = ''
let needsStore = false
let progress: Progress | undefined
let ids = new Map<string, string>()
const pending = new Set<string>()
let retry: ReturnType<typeof setInterval> | undefined

export function steamStatus() { return status }

// Only the separate Steam distribution contains this marker and the native SDK.
export function initSteam() {
  if (process.platform !== 'win32' || !app.isPackaged) return
  const root = path.join(process.resourcesPath, 'steam')
  const marker = path.join(root, 'app.json')
  if (!fs.existsSync(marker)) return
  const base = path.join(app.getPath('appData'), 'HeartbeatCat')
  status = { account: '[[steam.localGuest]]', cloud: '[[steam.localOnlySignInSteamRestart]]' }
  try {
    const { appId, achievements } = JSON.parse(fs.readFileSync(marker, 'utf8'))
    if (!appId) status.cloud = '[[steam.previewNoAppIdProgressSaved]]'
    if (appId > 0 && String(appId) === process.env.SteamAppId) {
      const sdk: SteamClient = require(path.join(root, 'index.js')).init()
      const player = sdk.localplayer.getSteamId()
      if (sdk.utils.getAppId() === appId && player.accountId > 0 && player.steamId64 > 0n) {
        ids = new Map(achievements.map((a: { id: string; api: string }) => [a.id, a.api]))
        status = { account: sdk.localplayer.getName(), cloud: '[[steam.offSavedLocally]]' }
        account = player.steamId64.toString()
        client = sdk
        if (sdk.cloud.isEnabledForAccount() && sdk.cloud.isEnabledForApp()) {
          cloudFile = path.join(base, 'Steam', account, 'progress.json')
          status.cloud = '[[steam.onSteamSyncsAtStartupExit]]'
        }
      }
    }
  } catch { /* A missing Steam client does not prevent offline use. */ }
  const profile = path.join(base, 'Profiles', account || 'guest')
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
  stateFile = path.join(profile, 'steam-state.json')
}

export function steamSaveError() {
  if (status) status.cloud = '[[steam.savedLocallyCloudSaveUnchanged]]'
  cloudFile = ''
  incoming = undefined
}

export function startSteamSync() {
  if (!client || !getConfig().managedLocal) return
  try {
    if (fs.existsSync(stateFile)) {
      lastLocal = fs.readFileSync(stateFile, 'utf8')
      const saved = JSON.parse(lastLocal)
      if (Array.isArray(saved.badges)) state = { ...saved, badges: saved.badges.filter((id: string) => ids.has(id)) }
    }
    if (cloudFile && fs.existsSync(cloudFile)) {
      const raw = fs.readFileSync(cloudFile, 'utf8')
      if (digest(raw) !== state.lastFile || !fs.existsSync(path.join(app.getPath('userData'), 'heartbeat.db'))) {
        const save = JSON.parse(raw)
        if (save.version !== 1 || !save.progress || !Array.isArray(save.badges)) throw Error('Unsupported save')
        // Apply settings only after SQLite has committed the whole inventory.
        incoming = { progress: save.progress, badges: save.badges, settings: restoreSettings(getConfig(), save.settings) }
      }
    }
  } catch { steamSaveError() }
  onConfigSaved(checkpoint)
  retry = setInterval(flushAchievements, 60_000)
  app.once('before-quit', () => {
    clearInterval(retry)
    checkpoint()
    flushAchievements()
  })
}

export function steamWorkerData() {
  if (client && getConfig().managedLocal) return { deviceId: getConfig().deviceId, incoming: incoming?.progress }
}

function flushAchievements() {
  if (!client || (!pending.size && !needsStore)) return
  try {
    if (client.localplayer.getSteamId().steamId64.toString() !== account) return
    for (const api of pending) {
      if (client.achievement.isActivated(api)) pending.delete(api)
      else if (client.achievement.activate(api)) {
        pending.delete(api)
        needsStore = true
      }
    }
    if (needsStore && client.stats.store()) needsStore = false
  } catch { /* Retry from the durable unlocks, including after a restart. */ }
}

function checkpoint() {
  if (!progress || !client) return
  try {
    if (cloudFile) {
      const raw = JSON.stringify({ version: 1, settings: steamSettings(getConfig()), progress, badges: state.badges })
      const hash = digest(raw)
      if (hash !== state.lastFile) {
        atomicWrite(cloudFile, raw)
        state.lastFile = hash
      }
    }
    const local = JSON.stringify(state)
    if (local !== lastLocal) {
      atomicWrite(stateFile, local)
      lastLocal = local
    }
  } catch { steamSaveError() }
}

function unlock(badges: string[]) {
  for (const id of badges) {
    const api = ids.get(id)
    if (!api) continue
    if (!state.badges.includes(id)) state.badges.push(id)
    pending.add(api)
  }
  checkpoint()
  flushAchievements()
}

export function onSteamProgress(next: Progress, milestones: string[]) {
  const first = !progress
  const badges = [...next.achievements, ...milestones]
  if (incoming) {
    try { saveConfig(incoming.settings) } catch { steamSaveError() }
    if (incoming) badges.push(...incoming.badges)
    incoming = undefined
  }
  progress = next
  unlock(first ? [...badges, ...state.badges] : badges.filter(id => !state.badges.includes(id)))
}

export function recordSteamFocus() {
  const run = getConfig().focus.latest
  if (!client || !run || run.finishedAt !== run.endsAt) return
  const d = new Date(run.finishedAt)
  const day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  if (state.focusDay === day) return
  state.streak = state.focusDay === day - 1 ? (state.streak ?? 0) + 1 : 1
  state.focusDay = day
  unlock(state.streak >= 3 ? ['first-focus', 'focus-3'] : ['first-focus'])
}
