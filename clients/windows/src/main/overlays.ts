import { screen, type BrowserWindow, type Display, type Rectangle } from 'electron'
import type { OverlayPosition } from './config-store'
import { projectPosition } from './cat-layout'
import { getMacInput } from './mac-input'
import { macFullscreen, windowsFullscreen } from './fullscreen'

export function savedPlacement(saved?: OverlayPosition) {
  let display: Display
  if (!saved) display = screen.getPrimaryDisplay()
  else if (saved.displayId !== undefined) {
    display = screen.getAllDisplays().find(d => d.id === saved.displayId) ?? screen.getPrimaryDisplay()
  } else {
    display = screen.getDisplayNearestPoint(saved)
  }
  const area = display.workArea
  return { area, position: saved && projectPosition(saved, area) }
}

export function rememberPlacement(bounds: Rectangle) {
  const display = screen.getDisplayMatching(bounds)
  return { ...bounds, displayId: display.id, area: display.workArea }
}

export function watchDisplays(win: BrowserWindow, refit: () => void) {
  const update = () => {
    refit()
    refreshOverlays()
  }
  screen.on('display-added', update)
  screen.on('display-removed', update)
  screen.on('display-metrics-changed', update)
  win.once('closed', () => {
    screen.off('display-added', update)
    screen.off('display-removed', update)
    screen.off('display-metrics-changed', update)
  })
}

// Only restore windows hidden by this controller. A user close removes the
// window entirely. Neither transition changes visibility preferences.
const overlays = new Map<BrowserWindow, boolean>()
let timer: ReturnType<typeof setInterval> | undefined
let check: ReturnType<typeof windowsFullscreen> | undefined

export function refreshOverlays() {
  if (!overlays.size) return
  const windows = process.platform === 'darwin' ? getMacInput().windowBounds() : undefined
  const covered = new Map<number, boolean>()
  for (const [win, hidden] of overlays) {
    if (win.isDestroyed()) continue
    const display = screen.getDisplayMatching(win.getBounds())
    if (!covered.has(display.id)) {
      covered.set(display.id, windows ? macFullscreen(windows, display.bounds)
        : check!(screen.dipToScreenRect(null, display.bounds)))
    }
    const hide = covered.get(display.id)!
    if (hide === hidden) continue
    overlays.set(win, hide)
    if (hide) win.hide()
    else win.showInactive()
  }
}

export function presentOverlay(win: BrowserWindow) {
  if (process.platform === 'win32' && !check) {
    try { check = windowsFullscreen() }
    catch (err) { console.warn('[overlay] fullscreen detection unavailable', err) }
  }
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true })
  } else if (!check) { win.showInactive(); return }
  if (!overlays.has(win)) {
    overlays.set(win, true)
    win.once('closed', () => {
      overlays.delete(win)
      if (!overlays.size) {
        clearInterval(timer)
        timer = undefined
      }
    })
  }
  refreshOverlays()
  timer ??= setInterval(refreshOverlays, 750)
}
