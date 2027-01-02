import { language, t } from './language'
import { initReplay, showReplay } from './replay'
import { request } from './transport'
import { agentHub } from './agents'
import { catWindowLayout } from './cat-layout'
import { presentOverlay, refreshOverlays, rememberPlacement, savedPlacement, watchDisplays } from './overlays'
import { startLocalService } from './local-service'
import { startOuting, stopOuting, outingBusy } from './outing'
import { createCustomPet, petAppearanceView, saveCustomPet, type CatArt } from './custom-pet'
import { app, BrowserWindow, clipboard, ipcMain, Menu, MenuItem, Notification, protocol, screen, systemPreferences, type IpcMainInvokeEvent } from 'electron'
import path from 'path'
import { mkdirSync } from 'node:fs'
import { loadConfig, saveConfig, getConfig, isCatAppearance, isBuiltinCat, checkedFaceCode } from './config-store'
import { localDateKey } from './activity-snapshot'
import { refreshTray, createTray, showCatMenu } from './tray'
import { resizeActivityWidget, registerActivityWidget, showActivityWidget, toggleActivityWidget, refreshActivityWidget, refreshWidgetControls, showPrivacyMenu, refreshWidgetRoutine, refreshWidgetPet, sendWidgetPetInput, showWidgetFeedback, showGoalSettings, openDashboard } from './activity-widget'
import { startHeartbeatLoop, stopHeartbeatLoop, restartHeartbeatLoop, initializeCapture, getCaptureState, getHeartbeatSyncStatus, saveCaptureSettings, syncAfterRegistration } from './heartbeat-loop'
import { stopInputHook, setInputCallback } from './input'
import { checkSetup } from './setup-check'
import { openInputPermission, openTitlePermission, readMacPermissions, refreshInputHook } from './input-permissions'
import * as bongoApi from './bongo-api'
import { bindOutfitWindow, initializeOutfitPreview, switchOutfitOwner, setBongoCatWindowRef, pushEnergyUpdate, outfitOwner, publishOutfit, pushEquipUpdate, pushLevelUpdate, refreshProfile } from './energy-push'
import { forwardToRenderer, connectWs, disconnectWs, setWsBongoCatRef, sendWsInputEvent, sendWsEquipChange } from './ws-client'
import { CAT_MESSAGES, type CatFeedback } from './cat-routine'
import { startRoutineTimer } from './routine-timer'
import { versionLabel } from './version'
import { initSteam, recordSteamFocus, startSteamSync, steamStatus } from './steam'

let configWindow:   BrowserWindow | null = null
let agents: ReturnType<typeof agentHub>
let bongoCatWindow: BrowserWindow | null = null
let wardrobeWindow: BrowserWindow | null = null
let customPreview: CatArt | undefined
let friendsWindow:  BrowserWindow | null = null
let lastInputAt = 0
const sessionInput = { keyboard: 0, mouse: 0 }

function isSettingsSender(event: IpcMainInvokeEvent): boolean {
  return configWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame
}

function isWardrobeSender(event: IpcMainInvokeEvent): boolean {
  return wardrobeWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame
}

function isCatSender(event: IpcMainInvokeEvent): boolean {
  return bongoCatWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame
}

function updateDeveloperMenu(items: MenuItem[], enabled: boolean): void {
  for (const item of items) {
    if (item.role?.toLowerCase() === 'toggledevtools') {
      item.visible = enabled
      item.enabled = enabled
    }
    if (item.submenu) updateDeveloperMenu(item.submenu.items, enabled)
  }
}

function setupDiagnostics() {
  const { status, inputReady } = getCaptureState()
  const macPermissions = process.platform === 'darwin' ? readMacPermissions() : undefined
  return { steam: steamStatus(), capture: status, inputReady, macPermissions, lastInputAt, ...getHeartbeatSyncStatus() }
}

const preloadPath = path.join(__dirname, '..', 'preload', 'preload.js')

function rendererPath(file: string): string {
  return path.join(app.getAppPath(), 'src', 'renderer', file)
}

// ── Config window ────────────────────────────────────────────────────────

function showConfigWindow(): void {
  if (configWindow) { configWindow.focus(); return }

  configWindow = new BrowserWindow({
    width: 500, height: 730,
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#141414',
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false },
  })

  configWindow.loadFile(rendererPath('config/index.html'), { query: { lang: language() } })
  configWindow.on('closed', () => { configWindow = null })
}

// ── Bongo Cat overlay ────────────────────────────────────────────────────

function applyCatLayout(drop?: Electron.Point, restore = false) {
  const win = bongoCatWindow
  if (!win || win.isDestroyed()) return
  const settings = getConfig().floating
  const old = win.getBounds()
  const { area, position } = restore ? savedPlacement(settings.position) : {
    area: (drop ? screen.getDisplayNearestPoint(drop) : screen.getDisplayMatching(old)).workArea,
    position: old,
  }
  const { zoom, bounds } = catWindowLayout({ ...settings, position }, area)
  win.setIgnoreMouseEvents(settings.clickThrough)
  win.webContents.setZoomFactor(zoom)
  win.setBounds(bounds)
  win.webContents.send('cat:only', settings.catOnly, settings.clickThrough)
}

function rememberCatPosition(win: BrowserWindow) {
  saveConfig({ floating: { ...getConfig().floating, position: rememberPlacement(win.getBounds()) } })
}

function bindCatPointer(win: BrowserWindow): void {
  let offset: Electron.Point | undefined
  let moved = false
  watchDisplays(win, () => {
    // A display can disappear mid-drag without a final pointer-up event.
    offset = undefined
    if (win === bongoCatWindow) applyCatLayout(undefined, true)
  })
  win.on('hide', () => { offset = undefined })
  win.webContents.on('context-menu', (event, params) => {
    if (params.isEditable || getConfig().floating.clickThrough) return
    event.preventDefault()
    offset = undefined
    showCatMenu(win)
  })
  win.webContents.ipc.on('cat:drag', (event, phase) => {
    if (win !== bongoCatWindow || event.senderFrame !== win.webContents.mainFrame || getConfig().floating.clickThrough) return
    if (phase === 'end') {
      if (offset && moved) {
        // A large cat can still overlap the old screen when the cursor has
        // already crossed the boundary. Drop on the screen the user chose.
        applyCatLayout(screen.getCursorScreenPoint())
        rememberCatPosition(win)
        refreshOverlays()
      }
      offset = undefined
      return
    }
    // Use screen coordinates in DIP so dragging is independent of the pet's zoom.
    const cursor = screen.getCursorScreenPoint()
    if (phase === 'start') {
      moved = false
      const [x, y] = win.getPosition()
      offset = { x: cursor.x - x, y: cursor.y - y }
    } else if (phase === 'move' && offset) {
      moved = true
      win.setPosition(cursor.x - offset.x, cursor.y - offset.y)
    }
  })
}

function showBongoCat(): void {
  if (bongoCatWindow) return

  const settings = getConfig().floating
  const { area, position } = savedPlacement(settings.position)
  const { bounds, zoom } = catWindowLayout({ ...settings, position }, area)
  bongoCatWindow = new BrowserWindow({
    ...bounds,
    show: false,
    paintWhenInitiallyHidden: false,
    frame: false, transparent: true,
    alwaysOnTop: true, skipTaskbar: true, fullscreenable: false,
    resizable: false,
    hasShadow: false,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false,
      partition: 'floating-cat', zoomFactor: zoom },
  })

  const win = bongoCatWindow
  bindCatPointer(win)
  bindOutfitWindow(win)
  win.on('show', () => win.webContents.send('session-input', sessionInput))
  win.webContents.on('did-finish-load', () => {
    if (win !== bongoCatWindow) return
    applyCatLayout()
    presentOverlay(win)
    agents.publish()
    bongoCatWindow?.webContents.send('cat:rest-state', Boolean(getConfig().routine.rest))
    bongoCatWindow?.webContents.send('cat:focus-state', getConfig().focus.active)
    void pushEquipUpdate()
  })
  bongoCatWindow.loadFile(rendererPath('bongo-cat/index.html'), { query: { lang: language() } })
  setBongoCatWindowRef(bongoCatWindow)
  setWsBongoCatRef(bongoCatWindow)
  win.on('closed', () => {
    if (bongoCatWindow && bongoCatWindow !== win) return
    bongoCatWindow = null
    setBongoCatWindowRef(null)
    setWsBongoCatRef(null)
  })
}

function hideBongoCat(): void {
  if (bongoCatWindow) { bongoCatWindow.close(); bongoCatWindow = null }
}

function toggleBongoCat(): void {
  saveConfig({ showBongoCat: !bongoCatWindow })
  if (bongoCatWindow) hideBongoCat(); else showBongoCat()
}

function showCatFeedback(event: CatFeedback): void {
  if (event === 'focus-finished') recordSteamFocus()
  const message = CAT_MESSAGES[event]
  const widgetVisible = showWidgetFeedback(event)
  if (bongoCatWindow?.isVisible() && !bongoCatWindow.webContents.isLoadingMainFrame()) {
    bongoCatWindow.webContents.send('cat:feedback', { ...message, event })
  } else if (!widgetVisible && Notification.isSupported()) {
    new Notification({ title: t(message.title), body: t(message.body), silent: true }).show()
  }
}

// ── Wardrobe window ──────────────────────────────────────────────────────

function showWardrobeWindow(): BrowserWindow {
  if (wardrobeWindow) {
    if (wardrobeWindow.isMinimized()) wardrobeWindow.restore()
    wardrobeWindow.focus()
    return wardrobeWindow
  }

  const { width, height } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  wardrobeWindow = new BrowserWindow({
    width: Math.min(960, width), height: Math.min(740, height),
    minWidth: Math.min(680, width), minHeight: Math.min(590, height),
    resizable: true,
    autoHideMenuBar: true,
    backgroundColor: '#fff9ec',
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false },
    show: false,
  })

  bindOutfitWindow(wardrobeWindow)
  wardrobeWindow.loadFile(rendererPath('wardrobe/index.html'), { query: { lang: language() } })
  wardrobeWindow.once('ready-to-show', () => wardrobeWindow?.show())
  wardrobeWindow.on('closed', () => { wardrobeWindow = null; customPreview = undefined })
  return wardrobeWindow
}

// ── Friends window ───────────────────────────────────────────────────────

function showFriendsWindow(): void {
  if (friendsWindow) { friendsWindow.focus(); return }

  friendsWindow = new BrowserWindow({
    width: 500, height: 550,
    resizable: true,
    autoHideMenuBar: true,
    backgroundColor: '#141414',
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false },
    show: false,
  })

  friendsWindow.loadFile(rendererPath('friends/index.html'), { query: { lang: language() } })
  friendsWindow.once('ready-to-show', () => friendsWindow?.show())
  friendsWindow.on('closed', () => { friendsWindow = null })
}

// ── Auto-register user ──────────────────────────────────────────────────

function registrationKey(cfg: ReturnType<typeof getConfig>): string {
  return JSON.stringify([cfg.serverUrl, cfg.apiKey, cfg.deviceId, cfg.deviceName, cfg.userId])
}

let registeredKey: string | undefined
let deniedKey: string | undefined
let registering = false

function registrationProblem(): 'unauthorized' | 'registering' | undefined {
  const key = registrationKey(getConfig())
  if (registeredKey === key) return undefined
  return deniedKey === key ? 'unauthorized' : 'registering'
}

function refreshOutfitOwner(previous: ReturnType<typeof getConfig>) {
  if (outfitOwner(previous) === outfitOwner()) return
  stopOuting()
  refreshActivityWidget()
  switchOutfitOwner()
  wardrobeWindow?.reload()
}

async function ensureUserRegistered(): Promise<void> {
  const cfg = getConfig()
  const key = registrationKey(cfg)
  if (registering || registeredKey === key) return
  registering = true
  try {
    const result = await bongoApi.registerUser(cfg.deviceId, cfg.deviceName, cfg.userId)
    if (key !== registrationKey(getConfig())) return
    if (!result.user?.id) throw new Error('[[settings.invalidDeviceProfile]]')
    const updated = saveConfig({ userId: result.user.id, friendCode: result.user.friend_code })
    refreshOutfitOwner(cfg)
    registeredKey = registrationKey(updated)
    deniedKey = undefined
    syncAfterRegistration()
    connectWs()
    void pushEquipUpdate()
  } catch (err) {
    if (err instanceof bongoApi.ApiRequestError && [401, 403].includes(err.status)) deniedKey = key
    console.warn('[bongo] registration failed, will retry:', (err as Error).message)
  } finally {
    registering = false
    if (key !== registrationKey(getConfig()) && !registeredKey) void ensureUserRegistered()
  }
}

// ── App lifecycle ────────────────────────────────────────────────────────

const localDevelopment = !app.isPackaged && process.argv.includes('--local-desktop')
if (app.isPackaged && process.platform === 'darwin' && require('../../package.json').recordingProfile === true) {
  const profile = path.join(app.getPath('appData'), 'heartbeat-cat-recording')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
} else if (localDevelopment) {
  app.setPath('userData', path.join(app.getPath('appData'), 'heartbeat-cat-local-dev'))
}

protocol.registerSchemesAsPrivileged([{
  scheme: 'heartbeat', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}])

if (process.platform === 'win32') app.setAppUserModelId('com.heartbeat.desktop')
// The installed and Steam builds share input hooks and agent endpoints.
// Acquire the common lock before Steam selects its per-account userData path.
const primary = app.requestSingleInstanceLock()
if (primary) initSteam()
if (!primary) app.quit()
else app.whenReady().then(async () => {
  const appIcon = rendererPath('branding/app-icon.png')
  if (process.platform === 'win32') app.on('browser-window-created', (_, win) => win.setIcon(appIcon))
  loadConfig(localDevelopment)
  startSteamSync()
  initializeOutfitPreview(app.getPath('userData'))
  await startLocalService(() => {
    disconnectWs()
    registeredKey = undefined
    restartHeartbeatLoop()
    void ensureUserRegistered()
  }, forwardToRenderer)
  const firstLaunch = !getConfig().userId
  if (steamStatus()) await ensureUserRegistered()
  const cfg = getConfig()
  agents=agentHub(()=>bongoCatWindow)
  registerActivityWidget(showConfigWindow)
  initializeCapture(() => {
    if (['paused', 'locked', 'suspended', 'idle'].includes(getCaptureState().status)) stopOuting()
    refreshWidgetControls()
  }, registrationProblem)
  initReplay()
  ipcMain.on('replay:open', event => {
    if (configWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame) showReplay()
  })
  app.on('second-instance', showConfigWindow)
  app.on('activate', () => { if (!BrowserWindow.getFocusedWindow()) showConfigWindow() })

  // Isolated authoring surface. Trials never write appearance, inventory or capture settings.
  let studio: BrowserWindow | null = null
  let trial: string | null = null
  let temporaryCat: BrowserWindow | null = null
  function preview(json: string | null) {
    if (json) stopOuting()
    trial = json
    if (trial && !bongoCatWindow) {
      showBongoCat()
      temporaryCat = bongoCatWindow
    }
    if (!trial && temporaryCat) {
      if (temporaryCat === bongoCatWindow) hideBongoCat()
      temporaryCat = null
      return
    }
    const win = bongoCatWindow
    if (!win) return
    const send = () => {
      if (!win.isDestroyed()) win.webContents.send('studio:preview', trial)
    }
    if (win.webContents.isLoadingMainFrame()) win.webContents.once('did-finish-load', send)
    else send()
  }
  ipcMain.handle('outing:preview', event => {
    if (isSettingsSender(event)) return startOuting(bongoCatWindow)
  })
  ipcMain.handle('studio:open', event => {
    if (!isSettingsSender(event) || !getConfig().developerMode) return false
    if (studio) { studio.show(); return true }
    const win = new BrowserWindow({
      width: 1140, height: 830, minWidth: 740, minHeight: 600, autoHideMenuBar: true,
      backgroundColor: '#f1ede3',
      webPreferences: { preload: path.join(__dirname, '../preload/studio.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
    })
    studio = win
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', e => e.preventDefault())
    win.webContents.ipc.on('studio:trial', (e, json) => {
      if (e.senderFrame !== win.webContents.mainFrame || !getConfig().developerMode) return
      if (json === null || (typeof json === 'string' && json.length <= 8192)) preview(json)
    })
    const stop = () => { if (trial) preview(null) }
    win.webContents.on('did-start-loading', stop)
    win.webContents.on('render-process-gone', stop)
    win.once('closed', () => { studio = null; stop() })
    void win.loadFile(rendererPath('pet-studio/index.html'), { query: { lang: language() } })
    return true
  })

  // IPC: config
  ipcMain.handle('set-language', (event, choice) => {
    if (!isSettingsSender(event) || !['system', 'zh', 'en', 'ja', 'ko'].includes(choice)) return
    saveConfig({ language: choice })
    refreshTray()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('cat-language', language())
  })
  ipcMain.handle('get-config', () => getConfig())
  ipcMain.handle('developer-mode', (event, enabled: unknown) => {
    if (enabled === undefined && (isSettingsSender(event) || isCatSender(event))) return getConfig().developerMode
    if (!isSettingsSender(event) || typeof enabled !== 'boolean') return
    const mode = saveConfig({ developerMode: enabled }).developerMode
    updateDeveloperMenu(Menu.getApplicationMenu()?.items ?? [], mode)
    if (!mode) { stopOuting(); studio?.close() }
    if (!mode) for (const win of BrowserWindow.getAllWindows()) win.webContents.closeDevTools()
    bongoCatWindow?.webContents.send('developer-mode-updated', mode)
    return mode
  })
  ipcMain.handle('open-developer-tools', event => {
    if (!isSettingsSender(event) || !getConfig().developerMode) return false
    event.sender.openDevTools({ mode: 'detach' })
    return true
  })
  ipcMain.handle('check-setup', (event, values) => {
    if (!isSettingsSender(event) || !values) return null
    return checkSetup(String(values.serverUrl ?? ''), String(values.apiKey ?? ''), String(values.deviceId ?? ''))
  })
  ipcMain.handle('setup-version', (event, copy) => {
    if (!isSettingsSender(event)) return
    const label = versionLabel()
    if (copy) clipboard.writeText(t('app.fullName') + ' ' + label)
    return label
  })
  ipcMain.handle('setup-diagnostics', event => isSettingsSender(event) ? setupDiagnostics() : null)
  ipcMain.handle('setup-copy-diagnostics', event => {
    if (!isSettingsSender(event) || !getConfig().developerMode) return false
    const { capture, inputReady, macPermissions, lastInputAt, lastSync, pending, syncProblem, discarded, rejected, storageError } = setupDiagnostics()
    const permission = macPermissions?.inputMonitoring
    clipboard.writeText([
      `${t('app.fullName')} ${versionLabel()} (${process.platform} ${process.arch})`,
      `Capture: ${capture}`,
      `Input hook: ${inputReady ? 'ready' : 'not ready'}`,
      `Input Monitoring: ${permission === true ? 'granted' : permission === false ? 'not granted' : permission === null ? 'unknown' : 'not applicable'}`,
      `Last input this run: ${lastInputAt ? new Date(lastInputAt).toISOString() : 'none'}`,
      `Last sync: ${lastSync ? new Date(lastSync).toISOString() : 'unknown'}`,
      `Pending: ${pending}`,
      `Kept locally after rejection: ${rejected}`,
      `Sync error: ${syncProblem ?? 'none'}`,
      `Discarded: ${discarded}`,
      `Local queue storage error: ${storageError ? 'yes' : 'no'}`,
    ].join('\n'))
    return true
  })
  ipcMain.handle('setup-open-dashboard', event => isSettingsSender(event) && openDashboard())
  ipcMain.handle('check-input-permissions', async (event, request) => {
    if (!isSettingsSender(event)) return
    if (request === 'title') await openTitlePermission()
    const result = await (request === 'input' ? openInputPermission() : refreshInputHook())
    refreshWidgetControls()
    return result.mac ? { ...result, accessibility: systemPreferences.isTrustedAccessibilityClient(false), appName: app.getName() } : result
  })
  ipcMain.handle('save-config', async (event, partial) => {
    if (!isSettingsSender(event) || !partial || typeof partial !== 'object') return
    const previous = getConfig()
    // The developer switch has its own IPC and is not changed by the general settings form.
    delete partial.language
    delete partial.floating
    delete partial.developerMode
    delete partial.managedLocal
    delete partial.faceCode
    if (previous.managedLocal) {
      partial.serverUrl = previous.serverUrl
      partial.apiKey = ''
    }
    if (!previous.developerMode) {
      partial.deviceId = previous.deviceId
      partial.heartbeatInterval = previous.heartbeatInterval
    }
    const url = new URL(String(partial.serverUrl).trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('[[settings.useHttpOrHttpsUrl]]')
    }
    partial.serverUrl = url.href.replace(/\/$/, '')
    partial.deviceId = String(partial.deviceId).trim()
    partial.deviceName = String(partial.deviceName).trim()
    partial.apiKey = String(partial.apiKey ?? '').trim()
    if (!partial.deviceId || !partial.deviceName || partial.deviceId.length > 200 || partial.deviceName.length > 200) {
      throw new Error('[[settings.deviceIdNameRequiredUp200]]')
    }
    if (!Number.isInteger(partial.heartbeatInterval) || partial.heartbeatInterval < 2 || partial.heartbeatInterval > 20) {
      throw new Error('[[settings.invalidInterval]]')
    }
    if (previous.serverUrl !== partial.serverUrl || previous.deviceId !== partial.deviceId) {
      partial.userId = ''
      partial.friendCode = ''
    }
    const updated = saveCaptureSettings(partial)
    if (registrationKey(updated) !== registrationKey(previous)) {
      disconnectWs()
      registeredKey = undefined
    }
    refreshOutfitOwner(previous)
    if (updated.showBongoCat && !bongoCatWindow) showBongoCat()
    if (!updated.showBongoCat && bongoCatWindow) hideBongoCat()
    await ensureUserRegistered()
    return getConfig()
  })

  function publishAppearance() {
    const saved = getConfig().catAppearance
    bongoCatWindow?.webContents.send('cat-appearance-updated', saved)
    configWindow?.webContents.send('cat-appearance-updated', saved)
    wardrobeWindow?.webContents.send('cat-appearance-updated', saved)
    refreshWidgetPet()
  }
  ipcMain.handle('cat-appearance', (event, appearance: unknown) => {
    if (!isSettingsSender(event)) return
    if (appearance === undefined) return getConfig().catAppearance
    if (!isCatAppearance(appearance) || (appearance === 'studio' && !getConfig().faceCode)) throw new Error('[[settings.invalidAppearance]]')
    if (appearance !== getConfig().catAppearance) stopOuting()
    saveConfig({ catAppearance: appearance })
    publishAppearance()
    return appearance
  })

  ipcMain.handle('cat-art', event =>
    isSettingsSender(event) || isCatSender(event)
      ? petAppearanceView() : null)
  ipcMain.handle('create-custom-pet', async (event, source: unknown) => {
    if (source !== 'photo' && source !== 'png') return null
    const win = wardrobeWindow
    if (!win || win.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame) return null
    const created = await createCustomPet(win, source, status => {
      if (!win.isDestroyed()) win.webContents.send('custom-pet-progress', status)
    })
    if (!created || win !== wardrobeWindow) return null
    customPreview = created
    return created
  })

  // IPC: Bongo Cat gamification
  ipcMain.handle('bongo-register', async (_e, deviceId: string, displayName: string) => {
    const previous = getConfig()
    const result = await bongoApi.registerUser(deviceId, displayName)
    if (registrationKey(previous) !== registrationKey(getConfig())) return null
    saveConfig({ userId: result.user.id, friendCode: result.user.friend_code })
    refreshOutfitOwner(previous)
    void pushEquipUpdate()
    return result
  })

  ipcMain.handle('bongo-get-energy', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserEnergy(cfg.userId)
  })

  ipcMain.handle('bongo-open-box', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    try {
      const result = await bongoApi.openBox(cfg.userId)
      pushEnergyUpdate()
      return result
    } catch (err) {
      const msg = (err as Error).message ?? ''
      const match = msg.match(/"next_open_in"\s*:\s*(\d+)/)
      if (match) return { ok: false, next_open_in: Number(match[1]) }
      return { ok: false, error: msg }
    }
  })

  ipcMain.handle('bongo-get-catalog', async () => {
    return bongoApi.getCatalog()
  })

  ipcMain.handle('bongo-get-inventory', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return []
    return bongoApi.getInventory(cfg.userId)
  })

  ipcMain.on('wardrobe-open', (event, giftId?: string) => {
    if (event.sender !== bongoCatWindow?.webContents) return
    const target = showWardrobeWindow().webContents
    if (!giftId) return
    const tryOn = () => target.send('wardrobe-try', giftId)
    if (!target.getURL() || target.isLoadingMainFrame()) target.once('did-finish-load', tryOn)
    else tryOn()
  })
  ipcMain.on('wardrobe-desktop', event => {
    if (event.sender !== wardrobeWindow?.webContents) return
    if (!bongoCatWindow) toggleBongoCat()
    wardrobeWindow.minimize()
    bongoCatWindow?.moveTop()
  })
  ipcMain.handle('wardrobe-pet', event => isWardrobeSender(event) ? petAppearanceView() : null)
  ipcMain.handle('wardrobe-save', async (event, userId: string, changes: bongoApi.OutfitChange[],
    pet: { appearance?: string; scarf?: boolean; newArt?: boolean; faceCode?: string }) => {
    if (!isWardrobeSender(event)) return null
    const cfg = getConfig()
    const appearance = pet.appearance ?? cfg.catAppearance
    const faceCode = appearance === 'studio' ? checkedFaceCode(pet.faceCode ?? cfg.faceCode) : cfg.faceCode
    if (appearance === 'studio' && !faceCode) throw new Error('[[settings.invalidCode]]')
    const scarf = pet.scarf ?? cfg.pixelScarf
    if (!isCatAppearance(appearance) || typeof scarf !== 'boolean') throw new Error('[[settings.invalidOutfit]]')
    if (changes.length && (!cfg.userId || cfg.userId !== userId)) return null
    // A rejected inventory change must leave the local appearance untouched.
    const result = changes.length ? await bongoApi.saveOutfit(userId, changes) : null
    if (outfitOwner(cfg) !== outfitOwner()) return null
    if (changes.length && !result?.ok) return result
    stopOuting()
    if (pet.newArt && customPreview) {
      await saveCustomPet(customPreview)
      customPreview = undefined
    }
    if (pet.appearance !== undefined || pet.scarf !== undefined) {
      saveConfig({ catAppearance: appearance, pixelScarf: scarf, faceCode })
      publishAppearance()
    }
    if (!result) return { ok: true }
    publishOutfit(result.equipped)
    for (const item of result.equipped) {
      if (changes.some(change => change.slot === item.slot)) sendWsEquipChange(item.slot, item.item_id, item.svg_ref)
    }
    return result
  })

  ipcMain.handle('bongo-equip-item', async (_e, slot: string, itemId?: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    const result = await bongoApi.equipItem(cfg.userId, slot, itemId)
    if (outfitOwner(cfg) !== outfitOwner()) return null
    stopOuting()
    if (Array.isArray(result.equipped)) publishOutfit(result.equipped)
    else await pushEquipUpdate()
    const item = result.equipped?.find(entry => entry.slot === slot && entry.item_id === itemId)
    if (item) sendWsEquipChange(slot, item.item_id, item.svg_ref)
    return result
  })

  ipcMain.handle('bongo-get-item-svg', async (_e, svgRef: string) => {
    const cfg = getConfig()
    try {
      const res = await request(cfg.serverUrl, `/api/items/svg/${encodeURIComponent(svgRef)}`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
        signal: AbortSignal.timeout(5_000),
      })
      if (!res.ok) return null
      return res.text()
    } catch {
      return null
    }
  })

  ipcMain.handle('bongo-get-profile', () => refreshProfile())

  ipcMain.handle('bongo-craft', async (_e, items: Array<{ item_id: string; count: number }>, catalyst?: { resource_type: string; amount: number }) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    const result = await bongoApi.craftItems(cfg.userId, items, catalyst)
    pushEnergyUpdate()
    return result
  })

  // IPC: Achievements
  ipcMain.handle('bongo-get-achievement-catalog', async () => {
    return bongoApi.getAchievementCatalog()
  })

  ipcMain.handle('bongo-get-achievements', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return []
    return bongoApi.getUserAchievements(cfg.userId)
  })

  ipcMain.handle('bongo-get-achievement-progress', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getAchievementProgress(cfg.userId)
  })

  // IPC: Leaderboard
  ipcMain.handle('bongo-get-leaderboard-daily', async (_e, date?: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return []
    return bongoApi.getLeaderboardDaily(cfg.userId, date)
  })

  ipcMain.handle('bongo-get-leaderboard-weekly', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return []
    return bongoApi.getLeaderboardWeekly(cfg.userId)
  })

  // IPC: Interactions
  ipcMain.handle('bongo-send-interaction', async (_e, toUser: string, type: string, itemId?: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.sendInteraction(cfg.userId, toUser, type, itemId)
  })

  // IPC: RPG Level & Skills
  ipcMain.handle('bongo-get-level', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserLevel(cfg.userId)
  })

  ipcMain.handle('bongo-get-skill-tree', async () => {
    return bongoApi.getSkillTree()
  })

  ipcMain.handle('bongo-get-skills', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserSkills(cfg.userId)
  })

  ipcMain.handle('bongo-upgrade-skill', async (_e, skillId: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.upgradeSkill(cfg.userId, skillId)
  })

  // IPC: RPG Quests
  ipcMain.handle('bongo-get-active-quests', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getActiveQuests(cfg.userId)
  })

  ipcMain.handle('bongo-claim-quest-reward', async (_e, questId: number) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.claimQuestReward(cfg.userId, questId)
  })

  // IPC: Quest Shop
  ipcMain.handle('bongo-get-quest-shop', async () => {
    return bongoApi.getQuestShop()
  })

  ipcMain.handle('bongo-buy-shop-item', async (_e, shopItemId: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.buyShopItem(cfg.userId, shopItemId)
  })

  ipcMain.handle('bongo-get-tokens', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserTokens(cfg.userId)
  })

  // IPC: Resources & Roadmap
  ipcMain.handle('bongo-get-resources', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserResources(cfg.userId)
  })

  ipcMain.handle('bongo-get-intensity', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserIntensity(cfg.userId)
  })

  ipcMain.handle('bongo-get-roadmap', async (_e, count?: number) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getBoxRoadmap(cfg.userId, count)
  })

  ipcMain.handle('bongo-get-catalyst-config', async () => {
    return bongoApi.getCatalystConfig()
  })

  ipcMain.handle('bongo-get-unlock-config', async () => {
    return bongoApi.getSystemUnlockConfig()
  })

  // IPC: Daily input stats
  ipcMain.handle('bongo-get-daily-input', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getDailyInput(cfg.userId, localDateKey())
  })

  // IPC: Friends
  ipcMain.handle('bongo-add-friend', async (_e, friendCode: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.addFriend(cfg.userId, friendCode)
  })

  ipcMain.handle('bongo-get-friends', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return []
    return bongoApi.getFriends(cfg.userId)
  })

  ipcMain.handle('bongo-remove-friend', async (_e, friendId: string) => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.removeFriend(cfg.userId, friendId)
  })

  ipcMain.handle('bongo-get-friend-profile', async (_e, friendId: string) => {
    return bongoApi.getFriendProfile(friendId)
  })

  // Input hook — forward events to bongo cat renderer AND WebSocket
  setInputCallback((type, counted) => {
    if (counted) sessionInput[type]++
    if (bongoCatWindow?.isVisible()) {
      bongoCatWindow.webContents.send('input-event', { type, counted, total: sessionInput[type] })
    }
    sendWidgetPetInput(type)
    if (counted) {
      lastInputAt = Date.now()
      sendWsInputEvent(type)
    }
  })
  const refreshNativeInput = () => { void refreshInputHook().then(() => refreshWidgetControls()) }
  refreshNativeInput()
  if (process.platform === 'darwin') {
    app.on('browser-window-focus', refreshNativeInput)
    const permissionTimer = setInterval(refreshNativeInput, 15_000)
    app.once('before-quit', () => clearInterval(permissionTimer))
  }
  updateDeveloperMenu(Menu.getApplicationMenu()?.items ?? [], cfg.developerMode)
  app.once('before-quit', stopHeartbeatLoop)
  app.once('will-quit', stopInputHook)

  if (process.platform === 'darwin') {
    const menu = Menu.getApplicationMenu()
    const appMenu = menu?.items[0]?.submenu
    if (menu && appMenu) {
      appMenu.insert(1, new MenuItem({ label: t('tray.openSettings'), accelerator: 'Command+,', click: showConfigWindow }))
      Menu.setApplicationMenu(menu)
    }
  }

  // System tray
  createTray({
    onAgents: agents.open,
    onOuting: () => startOuting(bongoCatWindow),
    onLayout: patch => {
      saveConfig({ floating: { ...getConfig().floating, ...patch } })
      if (patch.widgetScale !== undefined) resizeActivityWidget()
      else {
        applyCatLayout()
        if (bongoCatWindow) rememberCatPosition(bongoCatWindow)
      }
    },
    onSettings:       showConfigWindow,
    onToggleBongoCat: toggleBongoCat,
    onToggleActivity: toggleActivityWidget,
    onReplay: showReplay,
    onPrivacy: showPrivacyMenu,
    onGoal: showGoalSettings,
    onWardrobe:       showWardrobeWindow,
    onFriends:        showFriendsWindow,
    onQuit: () => {
      disconnectWs()
      app.quit()
    },
  })

  // Bongo Cat
  if (cfg.showBongoCat) showBongoCat()
  if (cfg.activityWidget.visible) showActivityWidget()
  if (firstLaunch) showConfigWindow()

  const stopRoutine = startRoutineTimer(view => {
    if (view.active || view.rest) stopOuting()
    refreshWidgetRoutine(view)
    bongoCatWindow?.webContents.send('cat:rest-state', Boolean(view.rest))
    bongoCatWindow?.webContents.send('cat:focus-state', view.active)
  }, showCatFeedback)
  app.once('before-quit', stopRoutine)

  // Heartbeat
  startHeartbeatLoop()

  // Auto-register user for gamification
  await ensureUserRegistered()

  // Gifts are already owned. A retry only replays an unacknowledged presentation.
  let pollingGift = false
  let seen: {key:string; id:string} | undefined
  let notified: {key:string; id:string} | undefined
  function canPerform() {
    const cfg = getConfig()
    return !outingBusy() && !trial && !cfg.focus.active && !cfg.routine.rest &&
      bongoCatWindow?.isVisible() && getCaptureState().status === 'tracking' &&
      (isBuiltinCat(cfg.catAppearance) || cfg.catAppearance === 'studio')
  }
  async function pollGift() {
    const key = registrationKey(getConfig())
    if (pollingGift || registeredKey !== key || !getConfig().userId) return
    // Do not start another read while the stage can still produce a receipt.
    // Its response could otherwise clear or replay the just-presented gift.
    if (!canPerform() && seen?.key !== key && !wardrobeWindow?.isVisible()) return
    if (outingBusy() && seen?.key !== key) return
    pollingGift = true
    try {
      const {gift} = await bongoApi.pendingOuting(seen?.key === key ? seen.id : undefined)
      if (registrationKey(getConfig()) !== key) return
      seen = undefined
      if (!gift) return
      if (notified?.key !== key || notified.id !== gift.id) {
        notified = { key, id:gift.id }
        wardrobeWindow?.webContents.send('outing:received',gift)
      }
      if (!canPerform()) return
      startOuting(bongoCatWindow, {gift, presented() {
        if (key === registrationKey(getConfig())) {
          seen = {key,id:gift.id}
          bongoCatWindow?.webContents.send('outing:received', gift)
          void pollGift()
        }
      }})
    } catch { /* Retry after reconnection, including a lost acknowledgement. */ }
    finally { pollingGift = false }
  }
  const giftTimer = setInterval(() => void pollGift(), 12000)
  void pollGift()
  app.once('before-quit', () => { clearInterval(giftTimer); stopOuting() })

  const registrationTimer = setInterval(() => void ensureUserRegistered(), 15_000)
  app.once('before-quit', () => clearInterval(registrationTimer))

  // Push initial energy, equipment, and level state
  setTimeout(() => {
    pushEnergyUpdate().catch(() => {})
    pushEquipUpdate().catch(() => {})
    pushLevelUpdate().catch(() => {})
  }, 2000)

  console.log(`[heartbeat] ${cfg.deviceName} (${cfg.deviceId}) → ${cfg.managedLocal ? t('settings.localStorage') : cfg.serverUrl}`)
})

app.on('window-all-closed', () => { /* tray app — don't quit */ })
