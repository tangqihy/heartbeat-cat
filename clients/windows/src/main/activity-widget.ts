import { language, t } from './language'
import { bindOutfitWindow, pushEquipUpdate } from './energy-push'
import { petAppearanceView } from './custom-pet'
import { app, BrowserWindow, ipcMain, Menu, screen, shell, type IpcMainInvokeEvent } from 'electron'
import path from 'node:path'
import { activityDay, summarizeActivity } from './activity-snapshot'
import { ApiRequestError, getActivitySessions } from './bongo-api'
import { getCaptureState, setPrivacyPause } from './heartbeat-loop'
import { isFocusMinutes, focusRange, summarizeFocus } from './focus-session'
import { CAT_MESSAGES, type CatFeedback, validGoal } from './cat-routine'
import { updateRoutine } from './routine-timer'
import { deviceSource, getConfig, saveConfig, type ActivityWidgetSettings } from './config-store'

const WIDTH = 382
const HEIGHT = 556

let widget: BrowserWindow | null = null
let quitting = false
const focusHeights = { start: 352, running: 394, review: 504, goal: 433, rest: 338 }
let focusPanel: keyof typeof focusHeights | false = false
let focusOrigin: { x: number; y: number } | undefined

function saveWidget(partial: Partial<ActivityWidgetSettings>): void {
  try {
    saveConfig({ activityWidget: { ...getConfig().activityWidget, ...partial } })
  } catch (error) {
    console.warn('[activity-widget] could not save window settings:', (error as Error).message)
  }
}

export function resizeActivityWidget(): void {
  if (!widget) return
  const { x, y, width } = widget.getBounds()
  const scale = getConfig().floating.widgetScale / 100
  const dx = width - Math.round(WIDTH * scale)
  if (focusOrigin) focusOrigin.x += dx
  widget.webContents.setZoomFactor(scale)
  widget.setBounds(windowBounds({ x: x + dx, y }))
}

function windowBounds(position = getConfig().activityWidget.position) {
  const { compact } = getConfig().activityWidget
  const requestedHeight = focusPanel ? focusHeights[focusPanel] : compact ? 182 : HEIGHT
  const scale = getConfig().floating.widgetScale / 100
  const targetWidth = Math.round(WIDTH * scale)
  const targetHeight = Math.round(requestedHeight * scale)
  const display = position
    ? screen.getDisplayNearestPoint({ x: position.x + Math.floor(targetWidth / 2), y: position.y + Math.floor(targetHeight / 2) })
    : screen.getPrimaryDisplay()
  const area = display.workArea
  const width = Math.min(targetWidth, area.width)
  const height = Math.min(targetHeight, area.height)
  const x = position?.x ?? area.x + area.width - width - 16
  const y = position?.y ?? area.y + 16

  return {
    x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(y, area.y + area.height - height)),
    width,
    height,
  }
}

export function showActivityWidget(): void {
  if (widget) {
    widget.focus()
    return
  }

  const win = new BrowserWindow({
    ...windowBounds(),
    title: t('tray.heartbeatCatActivity'),
    frame: false,
    transparent: true,
    hasShadow: true,
    skipTaskbar: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: getConfig().activityWidget.pinned,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'activity-widget.js'),
      partition: 'activity-widget',
      zoomFactor: getConfig().floating.widgetScale / 100,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  widget = win
  bindOutfitWindow(win)
  win.webContents.on('did-finish-load', () => {
    if (widget === win) void pushEquipUpdate()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.once('ready-to-show', () => win.showInactive())

  const rememberPosition = () => {
    if (focusPanel) return
    const [x, y] = win.getPosition()
    const saved = getConfig().activityWidget.position
    if (saved?.x !== x || saved.y !== y) saveWidget({ position: { x, y } })
  }
  const keepOnScreen = () => {
    const { x, y, width, height } = windowBounds()
    win.setBounds({ x, y, width, height })
  }
  win.on('moved', rememberPosition)
  screen.on('display-removed', keepOnScreen)
  screen.on('display-metrics-changed', keepOnScreen)
  win.once('close', () => {
    if (!quitting) saveWidget({ visible: false })
  })
  win.once('closed', () => {
    screen.off('display-removed', keepOnScreen)
    screen.off('display-metrics-changed', keepOnScreen)
    widget = null
    focusPanel = false
    focusOrigin = undefined
  })

  void win.loadFile(path.join(app.getAppPath(), 'src', 'renderer', 'activity-widget', 'index.html'), {
    query: { lang: language(), compact: String(getConfig().activityWidget.compact) },
  }).catch(error => {
    console.error('[activity-widget] could not load:', error)
    if (!win.isDestroyed()) win.close()
  })
}

export function toggleActivityWidget(): void {
  if (widget) {
    widget.close()
    return
  }

  saveWidget({ visible: true })
  showActivityWidget()
}

export function refreshActivityWidget(): void {
  widget?.webContents.send('activity-widget:source-changed')
}

export function refreshWidgetControls(): void {
  widget?.webContents.send('activity-widget:capture-changed', getCaptureState())
}

export function showPrivacyMenu(): void {
  const state = getCaptureState()
  const paused = state.pauseUntil === 'manual' || typeof state.pauseUntil === 'number' && state.pauseUntil > Date.now()
  Menu.buildFromTemplate([
    { label: t('tray.pauseTrackingFor30Min'), click: () => setPrivacyPause('half-hour') },
    { label: t('tray.pauseUntilResumed'), click: () => setPrivacyPause('manual') },
    { type: 'separator' },
    { label: t('tray.resumeTracking'), enabled: paused, click: () => setPrivacyPause('resume') },
  ]).popup({ window: widget ?? undefined })
}

function isWidget(event: IpcMainInvokeEvent): boolean {
  return widget !== null && widget.webContents === event.sender
}

export function refreshWidgetRoutine(view: ReturnType<typeof updateRoutine>): void {
  widget?.webContents.send('activity-widget:routine', view)
}

export function refreshWidgetPet(): void {
  void petAppearanceView().then(view => widget?.webContents.send('activity-widget:pet', view))
}

export function sendWidgetPetInput(type: 'keyboard' | 'mouse'): void {
  if (widget?.isVisible()) widget.webContents.send('activity-widget:pet-input', type)
}

export function showWidgetFeedback(event: CatFeedback): boolean {
  if (!widget?.isVisible() || widget.webContents.isLoadingMainFrame()) return false
  widget.webContents.send('activity-widget:feedback', { ...CAT_MESSAGES[event], event })
  return true
}

export function showGoalSettings(): void {
  const alreadyOpen = widget !== null
  showActivityWidget()
  const win = widget
  if (!win) return
  const open = () => win.webContents.send('activity-widget:open-goal')
  if (!alreadyOpen || win.webContents.isLoadingMainFrame()) win.webContents.once('did-finish-load', open)
  else open()
}

export function registerActivityWidget(showInputSettings: () => void): void {
  app.once('before-quit', () => { quitting = true })

  ipcMain.handle('activity-widget:get-pet', event => isWidget(event) ? petAppearanceView() : null)

  ipcMain.handle('activity-widget:get-view', async event => {
    if (!isWidget(event)) return null
    const cfg = getConfig()
    const now = new Date()
    const { start, end } = activityDay(now)
    const base = {
      device: cfg.deviceName,
      day: start,
      observedAt: Math.floor(now.getTime() / 1000),
      pinned: cfg.activityWidget.pinned,
    }

    try {
      const sessions = await getActivitySessions(cfg.deviceId, start, end)
      return { ...base, status: 'ready', ...summarizeActivity(sessions, cfg.deviceId, now) }
    } catch (error) {
      const status = error instanceof ApiRequestError && error.status === 401 ? 'unauthorized' : 'offline'
      return { ...base, status }
    }
  })

  ipcMain.handle('activity-widget:focus-panel', (event, panel: unknown) => {
    if (!isWidget(event) || !widget) return false
    if (panel !== false && (typeof panel !== 'string' || !Object.hasOwn(focusHeights, panel))) return false
    if (panel === focusPanel) return !!focusPanel
    const [x, y] = widget.getPosition()
    if (!focusPanel && panel) focusOrigin = { x, y }
    focusPanel = panel as typeof focusPanel
    widget.setBounds(windowBounds(panel ? { x, y } : focusOrigin ?? { x, y }))
    if (!panel) focusOrigin = undefined
    return !!focusPanel
  })

  ipcMain.handle('activity-widget:get-focus', event => isWidget(event) ? updateRoutine() : null)
  ipcMain.handle('activity-widget:start-focus', (event, minutes: unknown) => {
    if (!isWidget(event) || !isFocusMinutes(minutes)) return null
    const cfg = getConfig()
    return updateRoutine({ type: 'start-focus', minutes, source: deviceSource(cfg), deviceName: cfg.deviceName })
  })
  ipcMain.handle('activity-widget:finish-focus', (event, startedAt: unknown) =>
    isWidget(event) ? updateRoutine({ type: 'finish-focus', startedAt }) : null)
  ipcMain.handle('activity-widget:set-goal', (event, minutes: unknown) =>
    isWidget(event) && validGoal(minutes) ? updateRoutine({ type: 'set-goal', minutes }) : null)
  ipcMain.handle('activity-widget:start-rest', event =>
    isWidget(event) ? updateRoutine({ type: 'start-rest' }) : null)
  ipcMain.handle('activity-widget:finish-rest', event =>
    isWidget(event) ? updateRoutine({ type: 'finish-rest' }) : null)
  ipcMain.handle('activity-widget:focus-report', async (event, startedAt: unknown) => {
    if (!isWidget(event)) return null
    updateRoutine()
    const run = getConfig().focus.latest
    if (!run || run.startedAt !== startedAt) return null
    const cfg = getConfig()
    if (run.source !== deviceSource(cfg)) return { status: 'source-changed' }
    const range = focusRange(run)
    try {
      const sessions = range.end > range.start ? await getActivitySessions(cfg.deviceId, range.start, range.end) : []
      if (run.source !== deviceSource(getConfig())) return { status: 'source-changed' }
      return { status: 'ready', ...summarizeFocus(run, sessions, cfg.deviceId) }
    } catch (error) {
      return { status: error instanceof ApiRequestError && error.status === 401 ? 'unauthorized' : 'offline' }
    }
  })

  ipcMain.handle('activity-widget:get-capture', event => isWidget(event) ? getCaptureState() : null)
  ipcMain.handle('activity-widget:input-settings', event => {
    if (isWidget(event)) showInputSettings()
  })
  ipcMain.handle('activity-widget:privacy', event => {
    if (isWidget(event)) showPrivacyMenu()
  })
  ipcMain.handle('activity-widget:set-compact', (event, compact: unknown) => {
    if (!isWidget(event) || !widget || typeof compact !== 'boolean') return null
    const [x, y] = widget.getPosition()
    saveWidget({ compact, position: { x, y } })
    widget.setBounds(windowBounds({ x, y }))
    return getConfig().activityWidget.compact
  })

  ipcMain.handle('activity-widget:set-pin', (event, pin: unknown) => {
    if (!isWidget(event) || typeof pin !== 'boolean' || !widget) return null
    widget.setAlwaysOnTop(pin)
    saveWidget({ pinned: pin })
    return pin
  })

  ipcMain.on('activity-widget:hide', event => {
    if (widget?.webContents === event.sender) widget.close()
  })

  ipcMain.handle('activity-widget:open-dashboard', event => isWidget(event) && openDashboard())
}

export async function openDashboard(): Promise<boolean> {
  try {
    if (getConfig().managedLocal) {
      const { openLocalDashboard } = await import('./local-dashboard')
      await openLocalDashboard()
      return true
    }
    const url = new URL(getConfig().serverUrl)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return false
    await shell.openExternal(url.href)
    return true
  } catch {
    return false
  }
}
