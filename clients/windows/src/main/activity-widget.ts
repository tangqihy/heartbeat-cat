import { app, BrowserWindow, ipcMain, Menu, screen, shell, type IpcMainInvokeEvent } from 'electron'
import path from 'node:path'
import { activityDay, summarizeActivity } from './activity-snapshot'
import { ApiRequestError, getActivitySessions } from './bongo-api'
import { getCaptureState, setPrivacyPause } from './heartbeat-loop'
import { finishFocus, settleFocus, isFocusMinutes, focusRange, summarizeFocus } from './focus-session'
import { deviceSource, getConfig, saveConfig, type ActivityWidgetSettings } from './config-store'

const WIDTH = 382
const HEIGHT = 556

let widget: BrowserWindow | null = null
let quitting = false
const focusHeights = { start: 308, running: 326, review: 476 }
let focusPanel: keyof typeof focusHeights | false = false
let focusOrigin: { x: number; y: number } | undefined

function saveWidget(partial: Partial<ActivityWidgetSettings>): void {
  try {
    saveConfig({ activityWidget: { ...getConfig().activityWidget, ...partial } })
  } catch (error) {
    console.warn('[activity-widget] could not save window settings:', (error as Error).message)
  }
}

function windowBounds(position = getConfig().activityWidget.position) {
  const { compact } = getConfig().activityWidget
  const requestedHeight = focusPanel ? focusHeights[focusPanel] : compact ? 182 : HEIGHT
  const display = position
    ? screen.getDisplayNearestPoint({ x: position.x + WIDTH / 2, y: position.y + requestedHeight / 2 })
    : screen.getPrimaryDisplay()
  const area = display.workArea
  const width = Math.min(WIDTH, area.width)
  const height = Math.min(requestedHeight, area.height)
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
    title: 'Heartbeat Cat · 活动挂件',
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
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  widget = win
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
    query: { compact: String(getConfig().activityWidget.compact) },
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
    { label: '暂停采集 30 分钟', click: () => setPrivacyPause('half-hour') },
    { label: '暂停至手动恢复', click: () => setPrivacyPause('manual') },
    { type: 'separator' },
    { label: '恢复采集', enabled: paused, click: () => setPrivacyPause('resume') },
  ]).popup({ window: widget ?? undefined })
}

function isWidget(event: IpcMainInvokeEvent): boolean {
  return widget !== null && widget.webContents === event.sender
}

function getFocus() {
  const saved = getConfig().focus
  const settled = settleFocus(saved, Date.now())
  if (saved !== settled) saveConfig({ focus: settled })
  return settled
}

function focusView(focus = getFocus()) {
  // The window needs timestamps and labels only. Keep the source binding in main.
  const run = focus.active
  const latest = focus.latest
  return {
    active: run && { startedAt: run.startedAt, endsAt: run.endsAt },
    latest: latest && {
      startedAt: latest.startedAt, endsAt: latest.endsAt, finishedAt: latest.finishedAt, deviceName: latest.deviceName,
    },
  }
}

export function registerActivityWidget(): void {
  app.once('before-quit', () => { quitting = true })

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
    if (panel !== 'start' && panel !== 'running' && panel !== 'review' && panel !== false) return false
    if (panel === focusPanel) return !!focusPanel
    const [x, y] = widget.getPosition()
    if (!focusPanel && panel) focusOrigin = { x, y }
    focusPanel = panel
    widget.setBounds(windowBounds(panel ? { x, y } : focusOrigin ?? { x, y }))
    if (!panel) focusOrigin = undefined
    return !!focusPanel
  })

  ipcMain.handle('activity-widget:get-focus', event => isWidget(event) ? focusView() : null)
  ipcMain.handle('activity-widget:start-focus', (event, minutes: unknown) => {
    if (!isWidget(event) || !isFocusMinutes(minutes)) return null
    const focus = getFocus()
    if (focus.active) return focusView(focus)

    const cfg = getConfig()
    const startedAt = Date.now()
    const next = {
      ...focus,
      active: { startedAt, endsAt: startedAt + minutes * 60_000, source: deviceSource(cfg), deviceName: cfg.deviceName },
    }
    saveConfig({ focus: next })
    return focusView(next)
  })
  ipcMain.handle('activity-widget:finish-focus', (event, startedAt: unknown) => {
    if (!isWidget(event)) return null
    const focus = getFocus()
    if (!focus.active || focus.active.startedAt !== startedAt) return focusView(focus)
    const next = finishFocus(focus, Date.now())
    saveConfig({ focus: next })
    return focusView(next)
  })
  ipcMain.handle('activity-widget:focus-report', async (event, startedAt: unknown) => {
    if (!isWidget(event)) return null
    const run = getFocus().latest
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

  ipcMain.handle('activity-widget:open-dashboard', async event => {
    if (!isWidget(event)) return false
    try {
      const url = new URL(getConfig().serverUrl)
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return false
      await shell.openExternal(url.href)
      return true
    } catch {
      return false
    }
  })
}
