import { app, BrowserWindow, ipcMain, screen, shell, type IpcMainInvokeEvent } from 'electron'
import path from 'node:path'
import { activityDay, summarizeActivity } from './activity-snapshot'
import { ApiRequestError, getActivitySessions } from './bongo-api'
import { getConfig, saveConfig, type ActivityWidgetSettings } from './config-store'

const WIDTH = 382
const HEIGHT = 520

let widget: BrowserWindow | null = null
let quitting = false

function saveWidget(partial: Partial<ActivityWidgetSettings>): void {
  try {
    saveConfig({ activityWidget: { ...getConfig().activityWidget, ...partial } })
  } catch (error) {
    console.warn('[activity-widget] could not save window settings:', (error as Error).message)
  }
}

function windowBounds() {
  const { position } = getConfig().activityWidget
  const display = position
    ? screen.getDisplayNearestPoint({ x: position.x + WIDTH / 2, y: position.y + HEIGHT / 2 })
    : screen.getPrimaryDisplay()
  const area = display.workArea
  const width = Math.min(WIDTH, area.width)
  const height = Math.min(HEIGHT, area.height)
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
  })

  void win.loadFile(path.join(app.getAppPath(), 'src', 'renderer', 'activity-widget', 'index.html')).catch(error => {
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

function isWidget(event: IpcMainInvokeEvent): boolean {
  return widget !== null && widget.webContents === event.sender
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
