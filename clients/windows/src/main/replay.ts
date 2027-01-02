import { language, t } from './language'
import { app, BrowserWindow, desktopCapturer, dialog, safeStorage, screen, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { Muxer, StreamTarget } from 'mp4-muxer'
import { localDateKey, isLockScreenApp } from './activity-snapshot'
import { requestScreenAccess, screenAllowed } from './input-permissions'
import { replayGuard } from './heartbeat-loop'
import { getForegroundApp } from './window-tracker'

type Settings = { enabled: boolean; interval: number; keep: number; display: string; exclude: string }
const defaults: Settings = { enabled: false, interval: 30, keep: 7, display: '', exclude: '' }
const dayPattern = /^\d{4}-\d{2}-\d{2}$/
const framePattern = /^(\d{13})_([\w-]+)\.frame$/
let settings = defaults
let root: string
let panel: BrowserWindow | undefined
let timer: NodeJS.Timeout | undefined
let message = '[[common.off]]'
let recording = false
let revision = 0

function validate(s: Settings): Settings {
  if (typeof s.enabled !== 'boolean' || ![10,30,60,120].includes(s.interval) ||
      ![1,3,7,30].includes(s.keep) || typeof s.display !== 'string' ||
      typeof s.exclude !== 'string') throw Error('[[replay.invalidCaptureSettings]]')
  return { enabled: s.enabled, interval: s.interval, keep: s.keep, display: s.display, exclude: s.exclude.trim() }
}

function dayPath(day: string) {
  if (!dayPattern.test(day)) throw Error('[[replay.invalidDate]]')
  return path.join(root, day)
}

async function dates() {
  const entries = await fs.promises.readdir(root, { withFileTypes: true })
  return entries.filter(e => e.isDirectory() && dayPattern.test(e.name)).map(e => e.name).sort().reverse()
}

async function frames(day: string) {
  const entries = await fs.promises.readdir(dayPath(day), { withFileTypes: true })
  return entries.flatMap(e => {
    const match = e.isFile() && framePattern.exec(e.name)
    return match ? [{ id: e.name, time: Number(match[1]), app: Buffer.from(match[2], 'base64url').toString() }] : []
  }).sort((a, b) => a.time - b.time)
}

async function deleteDay(day: string) {
  revision++
  const dir = dayPath(day)
  for (const f of await frames(day)) await fs.promises.unlink(path.join(dir, f.id))
  await fs.promises.rmdir(dir)
}

async function expire() {
  const since = new Date()
  since.setDate(since.getDate() - settings.keep + 1)
  const first = localDateKey(since)
  for (const day of await dates()) if (day < first) await deleteDay(day)
}

function state() {
  const screenBlocked = settings.enabled && !screenAllowed()
  return { settings, screenBlocked, message: screenBlocked ? '[[replay.screenPermission]]' : message, today: localDateKey(), displays: screen.getAllDisplays().map((d, i) =>
    ({ id: String(d.id), label: (d.label || '[[replay.screen]] ' + (i + 1)) + ' · ' + d.size.width + ' × ' + d.size.height })) }
}

function notify(updated = false) {
  if (panel && !panel.isDestroyed()) panel.webContents.send('replay-update', state(), updated)
}

// Only the selected monitor's JPEG is persisted. No frame enters the heartbeat
// payload, the activity database, the config file or the Steam progress writer.
async function sample() {
  if (!settings.enabled || recording) return
  recording = true
  const ticket = revision
  try {
    if (!screenAllowed()) return
    const guard = replayGuard()
    if (!guard) { message = '[[replay.pausedIdleLockedOrPrivacyPause]]'; return }
    const display = screen.getAllDisplays().find(d => String(d.id) === settings.display)
    if (!display) { message = '[[replay.waitingForDisplay]]'; return }
    if (panel?.isFocused()) { message = '[[replay.pausedDuringReplay]]'; return }
    const current = await getForegroundApp(false)
    if (!current || isLockScreenApp(current.appName)) { message = '[[settings.waitingForApp]]'; return }
    const normalize = (name: string) => name.trim().toLowerCase().replace(/\.exe$/, '')
    const excluded = settings.exclude.split(/[,，;；\n]/).map(normalize)
    if (excluded.includes(normalize(current.appName))) { message = '[[replay.currentAppExcluded]]'; return }
    if (!await safeStorage.isAsyncEncryptionAvailable()) { message = '[[replay.localEncryptionUnavailableSkipped]]'; return }
    const { width, height } = display.size
    const scale = Math.min(display.scaleFactor, 1600 / Math.max(width, height))
    const now = new Date(Date.now())
    const day = localDateKey(now)
    const dir = dayPath(day)
    if (ticket !== revision || guard.aborted || !replayGuard() || !screenAllowed()) return
    const sources = await desktopCapturer.getSources({ types: ['screen'],
      thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) } })
    const image = sources.find(s => s.display_id === settings.display)?.thumbnail
    if (!image || image.isEmpty()) { message = '[[replay.checkScreenRecordingPermissions]]'; return }
    const after = await getForegroundApp(false)
    if (after?.appName !== current.appName || panel?.isFocused()) { message = '[[replay.windowSwitchSkipped]]'; return }
    const label = Buffer.from(current.appName.slice(0, 40)).toString('base64url')
    const file = path.join(dir, now.getTime() + '_' + label + '.frame')
    const payload = await safeStorage.encryptStringAsync(image.toJPEG(79).toString('base64'))
    const disk = await fs.promises.statfs(root)
    if (disk.bavail * disk.bsize < 512 * 1024 * 1024) { message = '[[replay.under512MbFreeSkipped]]'; return }
    if (ticket !== revision || guard.aborted || !replayGuard() || !screenAllowed()) return
    fs.mkdirSync(dir, {recursive: true, mode: 0o700})
    fs.writeFileSync(file, payload, {flag:'wx', mode:0o600})
    message = '[[replay.lastCapture]] ' + now.toLocaleTimeString(language(), { hour12: false })
    notify(true)
  } catch {
    message = '[[replay.checkPermissionsDiskSpace]]'
  } finally {
    recording = false
    notify()
  }
}

function schedule() {
  revision++
  clearInterval(timer)
  message = settings.enabled ? '[[replay.waitingForNextCapture]]' : '[[common.off]]'
  if (settings.enabled) timer = setInterval(sample, settings.interval * 1000)
  notify()
}

export function initReplay() {
  const profile = app.getPath('userData')
  const id = createHash('sha256').update(profile).digest('hex').slice(0, 16)
  root = path.join(process.env.LOCALAPPDATA || profile, 'HeartbeatCat', 'Replay', id)
  try {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 })
    const file = path.join(root,'settings.json')
    if (fs.existsSync(file)) settings = validate(JSON.parse(fs.readFileSync(file, 'utf8')))
    schedule()
  } catch { message = '[[replay.settingsFailed]]' }
  const purge = () => void expire().catch(() => { message = '[[replay.cleanupFailed]]'; notify() })
  purge()
  const cleanup = setInterval(purge, 3600_000)
  app.once('before-quit', () => { revision++; clearInterval(timer); clearInterval(cleanup) })
}

function videoFile(day: string, fps: number) {
  dayPath(day)
  if (![5,10,15,30].includes(fps)) throw Error('[[replay.invalidFrameRate]]')
  const dir = path.join(root, 'Exports')
  fs.mkdirSync(dir, {recursive: true, mode: 0o700})
  const target = path.join(dir, t('app.name') + '-' + day + '-' + Date.now() + '.mp4')
  const temp = path.join(dir, randomUUID() + '.part')
  const fd = fs.openSync(temp, 'wx', 0o600)
  const mux = new Muxer({
    target: new StreamTarget({chunked:true, chunkSize:1024*1024,
      onData(data, position) { fs.writeSync(fd, data, 0, data.length, position) }}),
    video: {codec:'avc',width:1600,height:900,frameRate:fps}, fastStart: false,
  })
  return {
    mux,
    close(save: boolean) {
      try {
        try { if (save) mux.finalize() } finally { fs.closeSync(fd) }
        if (save) fs.renameSync(temp, target)
      } finally { fs.rmSync(temp, { force:true }) }
      return target
    },
  }
}

export function showReplay() {
  if (panel) { panel.show(); return }
  const win = panel = new BrowserWindow({
    title: t('replay.heartbeatCatDayReplay'), width:1080, height:810, minWidth:860, minHeight:680, autoHideMenuBar:true,
    icon:path.join(app.getAppPath(),'src/renderer/branding/app-icon.png'),
    webPreferences:{ preload:path.join(__dirname,'../preload/replay.js'), partition:'replay-local',
      sandbox:true, contextIsolation:true, nodeIntegration:false, devTools:false },
  })
  win.setContentProtection(true)
  const wc = win.webContents
  wc.setWindowOpenHandler(() => ({action:'deny'}))
  wc.on('will-navigate', e=>e.preventDefault())
  wc.session.webRequest.onBeforeRequest((details, done) => done({cancel: !/^(file|blob|data):/.test(details.url)}))
  const ipc = wc.ipc
  ipc.handle('replay-info', async () => ({...state(), dates: await dates()}))
  ipc.handle('replay-settings', async (_, value: Settings) => {
    const next = validate(value)
    if (next.enabled && !next.display) throw Error('[[replay.chooseScreen]]')
    if (next.enabled && !await requestScreenAccess()) return { ...state(), permissionDenied: true }
    const file = path.join(root,'settings.json')
    fs.writeFileSync(file+'.tmp', JSON.stringify(next), {mode:0o600})
    fs.renameSync(file+'.tmp',file)
    settings = next
    schedule()
    await expire()
    return state()
  })
  ipc.handle('replay-day', (_, day:string) => frames(day))
  ipc.handle('replay-image', async (_, day:string, id:string) => {
    if (!framePattern.test(id)) throw Error('[[replay.invalidRecord]]')
    const bytes = await fs.promises.readFile(path.join(dayPath(day),id))
    return Buffer.from((await safeStorage.decryptStringAsync(bytes)).result,'base64')
  })
  ipc.handle('replay-delete', async (_,day:string) => {
    const choice = await dialog.showMessageBox(win,{type:'warning',message:t('replay.confirmDelete', { date: day }),
      detail:t('replay.deleteWarning'),buttons:[t('common.cancel'),t('replay.deleteDay')],defaultId:0,cancelId:0})
    if (choice.response !== 1) return false
    await deleteDay(day)
    return true
  })
  let video: ReturnType<typeof videoFile> | undefined
  let saved: string | undefined
  const displaysChanged = () => notify()
  screen.on('display-added',displaysChanged)
  screen.on('display-removed',displaysChanged)
  ipc.handle('video-start', (_,day:string,fps:number) => {
    if (video) throw Error('[[replay.exportAlreadyInProgress]]')
    video = videoFile(day,fps)
  })
  ipc.handle('video-chunk', (_, ...args: Parameters<Muxer<StreamTarget>['addVideoChunkRaw']>) => {
    if (!video) throw Error('[[replay.noExportInProgress]]')
    video.mux.addVideoChunkRaw(...args)
  })
  ipc.handle('video-finish', (_,save:boolean) => {
    const current = video
    video = undefined
    if (!current) return
    const file = current.close(save)
    if (save) saved = file
    return file
  })
  ipc.on('video-show', () => { if (saved) shell.showItemInFolder(saved) })
  win.on('closed', () => {
    screen.off('display-added',displaysChanged)
    screen.off('display-removed',displaysChanged)
    panel=undefined
    video?.close(false)
  })
  win.loadFile(path.join(app.getAppPath(),'src/renderer/replay/index.html'), { query: { lang: language() } })
}
