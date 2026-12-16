import { agentHub } from './agents'
import { startOuting, stopOuting, outingBusy } from './outing'
import { createCustomPet, imageKeyStatus, petAppearanceView, saveImageKey } from './custom-pet'
import { app, BrowserWindow, clipboard, ipcMain, Menu, MenuItem, Notification, screen, type IpcMainInvokeEvent } from 'electron'
import path from 'path'
import { loadConfig, saveConfig, getConfig, isCatAppearance } from './config-store'
import { localDateKey } from './activity-snapshot'
import { createTray, showCatMenu } from './tray'
import { resizeActivityWidget, registerActivityWidget, showActivityWidget, toggleActivityWidget, refreshActivityWidget, refreshWidgetControls, showPrivacyMenu, refreshWidgetRoutine, refreshWidgetPet, sendWidgetPetInput, showWidgetFeedback, showGoalSettings, openDashboard } from './activity-widget'
import { startHeartbeatLoop, stopHeartbeatLoop, restartHeartbeatLoop, initializeCapture, getCaptureState, getHeartbeatSyncStatus } from './heartbeat-loop'
import { stopInputHook, setInputCallback } from './input'
import { checkSetup } from './setup-check'
import { openInputPermission, readMacPermissions, refreshInputHook } from './input-permissions'
import * as bongoApi from './bongo-api'
import { setBongoCatWindowRef, pushEnergyUpdate, publishOutfit, pushEquipUpdate, fetchAndPushDailyInput, pushLevelUpdate } from './energy-push'
import { connectWs, disconnectWs, setWsBongoCatRef, sendWsInputEvent, sendWsEquipChange } from './ws-client'
import { CAT_MESSAGES, type CatFeedback } from './cat-routine'
import { startRoutineTimer } from './routine-timer'
import { initSteam, activateAchievement, shutdownSteam } from './steam'

let configWindow:   BrowserWindow | null = null
let agents: ReturnType<typeof agentHub>
let bongoCatWindow: BrowserWindow | null = null
let wardrobeWindow: BrowserWindow | null = null
let friendsWindow:  BrowserWindow | null = null
let lastInputAt = 0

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
  return { capture: status, inputReady, macPermissions, lastInputAt, ...getHeartbeatSyncStatus() }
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

  configWindow.loadFile(rendererPath('config/index.html'))
  configWindow.on('closed', () => { configWindow = null })
}

// ── Bongo Cat overlay ────────────────────────────────────────────────────

function catBounds(win: BrowserWindow | null) {
  const { catOnly, catScale } = getConfig().floating
  const old = win?.getBounds()
  const area = (old ? screen.getDisplayMatching(old) : screen.getPrimaryDisplay()).workArea
  const width = Math.round((catOnly ? 228 : 300) * catScale / 100)
  const height = Math.round((catOnly ? 220 : 300) * catScale / 100)
  const cx = old ? old.x + old.width / 2 : area.x + area.width - width / 2 - 20
  const bottom = old ? old.y + old.height : area.y + area.height - 20
  return {
    width, height,
    x: Math.max(area.x, Math.min(Math.round(cx - width / 2), area.x + area.width - width)),
    y: Math.max(area.y, Math.min(bottom - height, area.y + area.height - height)),
  }
}

function applyCatLayout() {
  const win = bongoCatWindow
  if (!win) return
  const { catOnly, catScale, clickThrough } = getConfig().floating
  win.setIgnoreMouseEvents(clickThrough)
  win.webContents.setZoomFactor(catScale / 100)
  win.setBounds(catBounds(win))
  win.webContents.send('cat:only', catOnly)
}

function bindCatPointer(win: BrowserWindow): void {
  let offset: Electron.Point | undefined
  win.webContents.on('context-menu', (event, params) => {
    if (params.isEditable || getConfig().floating.clickThrough) return
    event.preventDefault()
    offset = undefined
    showCatMenu(win)
  })
  win.webContents.ipc.on('cat:drag', (event, phase) => {
    if (event.senderFrame !== win.webContents.mainFrame || getConfig().floating.clickThrough) return
    if (phase === 'end') { offset = undefined; return }
    // Use screen coordinates in DIP so dragging is independent of the pet's zoom.
    const cursor = screen.getCursorScreenPoint()
    if (phase === 'start') {
      const [x, y] = win.getPosition()
      offset = { x: cursor.x - x, y: cursor.y - y }
    } else if (phase === 'move' && offset) {
      win.setPosition(cursor.x - offset.x, cursor.y - offset.y)
    }
  })
}

function showBongoCat(): void {
  if (bongoCatWindow) return

  bongoCatWindow = new BrowserWindow({
    ...catBounds(null),
    show: false,
    frame: false, transparent: true,
    alwaysOnTop: true, skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false,
      partition: 'floating-cat', zoomFactor: getConfig().floating.catScale / 100 },
  })

  bindCatPointer(bongoCatWindow)
  bongoCatWindow.webContents.on('did-finish-load', () => {
    applyCatLayout()
    bongoCatWindow?.showInactive()
    agents.publish()
    bongoCatWindow?.webContents.send('cat:rest-state', Boolean(getConfig().routine.rest))
    bongoCatWindow?.webContents.send('cat:focus-state', getConfig().focus.active)
    void pushEquipUpdate()
  })
  bongoCatWindow.loadFile(rendererPath('bongo-cat/index.html'))
  setBongoCatWindowRef(bongoCatWindow)
  setWsBongoCatRef(bongoCatWindow)
  bongoCatWindow.on('closed', () => { bongoCatWindow = null; setBongoCatWindowRef(null); setWsBongoCatRef(null) })
}

function hideBongoCat(): void {
  if (bongoCatWindow) { bongoCatWindow.close(); bongoCatWindow = null }
}

function toggleBongoCat(): void {
  if (bongoCatWindow) hideBongoCat(); else showBongoCat()
}

function showCatFeedback(event: CatFeedback): void {
  const message = CAT_MESSAGES[event]
  const widgetVisible = showWidgetFeedback(event)
  if (bongoCatWindow?.isVisible() && !bongoCatWindow.webContents.isLoadingMainFrame()) {
    bongoCatWindow.webContents.send('cat:feedback', { ...message, event })
  } else if (!widgetVisible && Notification.isSupported()) {
    new Notification({ title: message.title, body: message.body, silent: true }).show()
  }
}

// ── Wardrobe window ──────────────────────────────────────────────────────

function showWardrobeWindow(): void {
  if (wardrobeWindow) { wardrobeWindow.focus(); return }

  wardrobeWindow = new BrowserWindow({
    width: 700, height: 600,
    resizable: true,
    autoHideMenuBar: true,
    backgroundColor: '#141414',
    webPreferences: { preload: preloadPath, contextIsolation: true, nodeIntegration: false },
    show: false,
  })

  wardrobeWindow.loadFile(rendererPath('wardrobe/index.html'))
  wardrobeWindow.once('ready-to-show', () => wardrobeWindow?.show())
  wardrobeWindow.on('closed', () => { wardrobeWindow = null })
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

  friendsWindow.loadFile(rendererPath('friends/index.html'))
  friendsWindow.once('ready-to-show', () => friendsWindow?.show())
  friendsWindow.on('closed', () => { friendsWindow = null })
}

// ── Auto-register user ──────────────────────────────────────────────────

function registrationKey(cfg: ReturnType<typeof getConfig>): string {
  return JSON.stringify([cfg.serverUrl, cfg.apiKey, cfg.deviceId, cfg.deviceName, cfg.userId])
}

let registeredKey: string | undefined
let registering = false

async function ensureUserRegistered(): Promise<void> {
  const cfg = getConfig()
  const key = registrationKey(cfg)
  if (registering || registeredKey === key) return
  registering = true
  try {
    const result = await bongoApi.registerUser(cfg.deviceId, cfg.deviceName, cfg.userId)
    if (key !== registrationKey(getConfig())) return
    const updated = saveConfig({ userId: result.user.id, friendCode: result.user.friend_code })
    registeredKey = registrationKey(updated)
    connectWs()
    void pushEquipUpdate()
    void fetchAndPushDailyInput()
  } catch (err) {
    console.warn('[bongo] registration failed, will retry:', (err as Error).message)
  } finally {
    registering = false
  }
}

// ── App lifecycle ────────────────────────────────────────────────────────

if (!app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(async () => {
  const cfg = loadConfig()
  agents=agentHub(()=>bongoCatWindow)
  registerActivityWidget(showConfigWindow)
  initializeCapture(refreshWidgetControls)
  app.on('second-instance', showConfigWindow)

  // Isolated authoring surface. Trials never write appearance, inventory or capture settings.
  let studio: BrowserWindow | null = null
  let trial: string | null = null
  let temporaryCat: BrowserWindow | null = null
  function preview(json: string | null) {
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
    void win.loadFile(rendererPath('pet-studio/index.html'))
    return true
  })

  // IPC: config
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
  ipcMain.handle('setup-diagnostics', event => isSettingsSender(event) ? setupDiagnostics() : null)
  ipcMain.handle('setup-copy-diagnostics', event => {
    if (!isSettingsSender(event) || !getConfig().developerMode) return false
    const { capture, inputReady, macPermissions, lastInputAt, lastSync, pending, syncProblem, discarded, rejected, storageError } = setupDiagnostics()
    const permission = macPermissions?.inputMonitoring
    clipboard.writeText([
      `My Heartbeat ${app.getVersion()} (${process.platform} ${process.arch})`,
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
  ipcMain.handle('pet-image-key', (event, value: unknown) => {
    if (configWindow?.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame) return
    if (value === undefined) return imageKeyStatus()
    if (typeof value === 'string') return saveImageKey(value.trim())
  })
  ipcMain.handle('check-input-permissions', event => {
    if (configWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame) {
      return refreshInputHook().then(result => { refreshWidgetControls(); return result })
    }
  })
  ipcMain.handle('open-input-permission', event => {
    if (configWindow?.webContents === event.sender && event.senderFrame === event.sender.mainFrame) {
      return openInputPermission().then(result => { refreshWidgetControls(); return result })
    }
  })
  ipcMain.handle('save-config', async (event, partial) => {
    if (!isSettingsSender(event) || !partial || typeof partial !== 'object') return
    const previous = getConfig()
    // The developer switch has its own IPC and is not changed by the general settings form.
    delete partial.floating
    delete partial.developerMode
    if (!previous.developerMode) {
      partial.deviceId = previous.deviceId
      partial.heartbeatInterval = previous.heartbeatInterval
      partial.aiModel = previous.aiModel
      partial.aiScreenshotEvery = previous.aiScreenshotEvery
    }
    const url = new URL(String(partial.serverUrl).trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('服务器地址必须是 HTTP 或 HTTPS 地址')
    }
    partial.serverUrl = url.href.replace(/\/$/, '')
    partial.deviceId = String(partial.deviceId).trim()
    partial.deviceName = String(partial.deviceName).trim()
    partial.apiKey = String(partial.apiKey ?? '').trim()
    if (!partial.deviceId || !partial.deviceName || partial.deviceId.length > 200 || partial.deviceName.length > 200) {
      throw new Error('设备 ID 和名称需要填写，最长 200 个字符')
    }
    if (!Number.isInteger(partial.heartbeatInterval) || partial.heartbeatInterval < 2 || partial.heartbeatInterval > 20) {
      throw new Error('心跳间隔须为 2 至 20 秒')
    }
    if (previous.serverUrl !== partial.serverUrl || previous.deviceId !== partial.deviceId) {
      partial.userId = ''
      partial.friendCode = ''
    }
    const updated = saveConfig(partial)
    if (registrationKey(updated) !== registrationKey(previous)) {
      stopOuting()
      refreshActivityWidget()
      publishOutfit([])
      wardrobeWindow?.reload()
    }
    disconnectWs()
    restartHeartbeatLoop()
    if (updated.showBongoCat && !bongoCatWindow) showBongoCat()
    if (!updated.showBongoCat && bongoCatWindow) hideBongoCat()
    await ensureUserRegistered()
    return getConfig()
  })

  ipcMain.handle('cat-appearance', (event, appearance: unknown) => {
    if (!isSettingsSender(event) && !isWardrobeSender(event)) return
    if (appearance === undefined) return getConfig().catAppearance
    if (!isCatAppearance(appearance)) throw new Error('无效的桌宠外观')
    const saved = saveConfig({ catAppearance: appearance }).catAppearance
    bongoCatWindow?.webContents.send('cat-appearance-updated', saved)
    configWindow?.webContents.send('cat-appearance-updated', saved)
    wardrobeWindow?.webContents.send('cat-appearance-updated', saved)
    refreshWidgetPet()
    return saved
  })

  ipcMain.handle('pixel-scarf', (event, worn: unknown) => {
    if (!isWardrobeSender(event)) return
    if (worn === undefined) return getConfig().pixelScarf
    if (typeof worn !== 'boolean') throw new Error('无效的围巾状态')
    const saved = saveConfig({ pixelScarf: worn }).pixelScarf
    bongoCatWindow?.webContents.send('cat-appearance-updated', getConfig().catAppearance)
    configWindow?.webContents.send('cat-appearance-updated', getConfig().catAppearance)
    refreshWidgetPet()
    return saved
  })

  ipcMain.handle('cat-art', event =>
    isSettingsSender(event) || isCatSender(event)
      ? petAppearanceView() : null)
  ipcMain.handle('create-custom-pet', async event => {
    const win = wardrobeWindow
    if (!win || win.webContents !== event.sender || event.senderFrame !== event.sender.mainFrame) return null
    const created = await createCustomPet(win, status => {
      if (!win.isDestroyed()) win.webContents.send('custom-pet-progress', status)
    })
    if (created) {
      saveConfig({ catAppearance: 'custom' })
      bongoCatWindow?.webContents.send('cat-appearance-updated', 'custom')
      configWindow?.webContents.send('cat-appearance-updated', 'custom')
      refreshWidgetPet()
    }
    return petAppearanceView()
  })

  // IPC: Bongo Cat gamification
  ipcMain.handle('bongo-register', async (_e, deviceId: string, displayName: string) => {
    const result = await bongoApi.registerUser(deviceId, displayName)
    saveConfig({ userId: result.user.id, friendCode: result.user.friend_code })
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

  ipcMain.handle('wardrobe-pet', event => {
    if (event.sender !== wardrobeWindow?.webContents || event.senderFrame !== event.sender.mainFrame) return null
    return petAppearanceView()
  })
  ipcMain.handle('wardrobe-save', async (event, userId: string, changes: bongoApi.OutfitChange[]) => {
    if (event.sender !== wardrobeWindow?.webContents || event.senderFrame !== event.sender.mainFrame) return null
    const cfg = getConfig()
    if (!cfg.userId || cfg.userId !== userId) return null
    const result = await bongoApi.saveOutfit(userId, changes)
    if (registrationKey(cfg) !== registrationKey(getConfig())) return null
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
    pushEquipUpdate()
    if (itemId) {
      const catalogItem = (await bongoApi.getCatalog()).find(c => c.id === itemId)
      if (catalogItem) sendWsEquipChange(slot, itemId, catalogItem.svg_ref)
    }
    return result
  })

  ipcMain.handle('bongo-get-item-svg', async (_e, svgRef: string) => {
    const cfg = getConfig()
    try {
      const res = await fetch(`${cfg.serverUrl}/api/items/svg/${encodeURIComponent(svgRef)}`, {
        headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : undefined,
        signal: AbortSignal.timeout(5_000),
      })
      if (!res.ok) return null
      return res.text()
    } catch {
      return null
    }
  })

  ipcMain.handle('bongo-get-profile', async () => {
    const cfg = getConfig()
    if (!cfg.userId) return null
    return bongoApi.getUserProfile(cfg.userId)
  })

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
    if (bongoCatWindow && !bongoCatWindow.isDestroyed()) {
      bongoCatWindow.webContents.send('input-event', { type, counted })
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
  app.once('will-quit', stopInputHook)

  if (process.platform === 'darwin') {
    const menu = Menu.getApplicationMenu()
    const appMenu = menu?.items[0]?.submenu
    if (menu && appMenu) {
      appMenu.insert(1, new MenuItem({ label: '设置…', accelerator: 'Command+,', click: showConfigWindow }))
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
      else applyCatLayout()
    },
    onSettings:       showConfigWindow,
    onToggleBongoCat: toggleBongoCat,
    onToggleActivity: toggleActivityWidget,
    onPrivacy: showPrivacyMenu,
    onGoal: showGoalSettings,
    onWardrobe:       showWardrobeWindow,
    onFriends:        showFriendsWindow,
    onQuit: () => {
      disconnectWs()
      stopHeartbeatLoop()
      stopInputHook()
      shutdownSteam()
      app.quit()
    },
  })

  // Bongo Cat
  if (cfg.showBongoCat) showBongoCat()
  if (cfg.activityWidget.visible) showActivityWidget()
  if (!cfg.userId) showConfigWindow()

  const stopRoutine = startRoutineTimer(view => {
    refreshWidgetRoutine(view)
    bongoCatWindow?.webContents.send('cat:rest-state', Boolean(view.rest))
    bongoCatWindow?.webContents.send('cat:focus-state', view.active)
  }, showCatFeedback)
  app.once('before-quit', stopRoutine)

  // Heartbeat
  startHeartbeatLoop()

  // Steam SDK (no-op if not configured or Steam not running)
  initSteam().catch(() => {})

  // Auto-register user for gamification
  await ensureUserRegistered()

  // Gifts are already owned. A retry only replays an unacknowledged presentation.
  let pollingGift = false
  let seen: {key:string; id:string} | undefined
  let notified: string | undefined
  function canPerform() {
    const cfg = getConfig()
    return !outingBusy() && !trial && !cfg.focus.active && !cfg.routine.rest &&
      bongoCatWindow?.isVisible() && getCaptureState().status === 'tracking' &&
      (cfg.catAppearance === 'golden' || cfg.catAppearance === 'bobtail')
  }
  async function pollGift() {
    const key = registrationKey(getConfig())
    if (pollingGift || registeredKey !== key || !getConfig().userId) return
    pollingGift = true
    try {
      const {gift} = await bongoApi.pendingOuting(seen?.key === key ? seen.id : undefined)
      if (registrationKey(getConfig()) !== key) return
      seen = undefined
      if (!gift) return
      if (notified !== gift.id) {
        notified = gift.id
        wardrobeWindow?.webContents.send('outing:received',gift)
      }
      if (!canPerform()) return
      startOuting(bongoCatWindow, {gift, returned() {
        if (key === registrationKey(getConfig())) {
          seen = {key,id:gift.id}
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

  // Push initial energy, equipment, daily input, and level state
  setTimeout(() => {
    pushEnergyUpdate().catch(() => {})
    pushEquipUpdate().catch(() => {})
    fetchAndPushDailyInput().catch(() => {})
    pushLevelUpdate().catch(() => {})
  }, 2000)

  function scheduleDailyInputRefresh(): void {
    const now = new Date()
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1)
    const msUntilMidnight = tomorrow.getTime() - now.getTime()
    setTimeout(() => {
      fetchAndPushDailyInput().catch(() => {})
      scheduleDailyInputRefresh()
    }, msUntilMidnight)
  }
  scheduleDailyInputRefresh()

  console.log(`[heartbeat] ${cfg.deviceName} (${cfg.deviceId}) → ${cfg.serverUrl}`)
})

app.on('window-all-closed', () => { /* tray app — don't quit */ })
