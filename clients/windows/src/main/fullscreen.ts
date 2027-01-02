import type { Rectangle } from 'electron'

// Electron reports DIPs. The Win32 client rectangle is in physical pixels.
export function coversDisplay(client: Rectangle, display: Rectangle) {
  // Allow fractional DPI rounding at the monitor edges.
  return client.x <= display.x + 1 && client.y <= display.y + 1 &&
    client.x + client.width >= display.x + display.width - 1 &&
    client.y + client.height >= display.y + display.height - 1
}

// The frontmost ordinary window at the centre of each monitor determines
// whether borderless content covers that monitor in the current Space.
export function macFullscreen(windows: Rectangle[], display: Rectangle) {
  const x = display.x + display.width / 2
  const y = display.y + display.height / 2
  const front = windows.find(w => w.x <= x && w.y <= y && w.x + w.width > x && w.y + w.height > y)
  return !!front && coversDisplay(front, display)
}

// Only query geometry, never titles, process names or screen contents.
export function windowsFullscreen() {
  const koffi: typeof import('koffi') = require('koffi')
  const user = koffi.load('user32.dll')
  const point = koffi.struct({ x: 'int32', y: 'int32' })
  const foreground = user.func('GetForegroundWindow', 'void *', [])
  const at = user.func('WindowFromPoint', 'void *', [point])
  const ancestor = user.func('GetAncestor', 'void *', ['void *', 'uint32'])
  const client = user.func('GetClientRect', 'int', ['void *', 'void *'])
  const origin = user.func('ClientToScreen', 'int', ['void *', 'void *'])
  const visible = user.func('IsWindowVisible', 'int', ['void *'])
  const minimized = user.func('IsIconic', 'int', ['void *'])
  const maximized = user.func('IsZoomed', 'int', ['void *'])
  const className = user.func('GetClassNameW', 'int', ['void *', 'void *', 'int'])
  const owner = user.func('GetWindowThreadProcessId', 'uint32', ['void *', 'void *'])
  const rect = Buffer.alloc(16), pid = Buffer.alloc(4), name = Buffer.alloc(512)

  function covers(hwnd: unknown, display: Rectangle) {
    if (!hwnd || !visible(hwnd) || minimized(hwnd) || maximized(hwnd)) return false
    if (!client(hwnd, rect) || !origin(hwnd, rect)) return false
    if (!coversDisplay({
      x: rect.readInt32LE(0), y: rect.readInt32LE(4),
      width: rect.readInt32LE(8), height: rect.readInt32LE(12),
    }, display)) return false
    if (!owner(hwnd, pid) || pid.readUInt32LE() === process.pid) return false
    const length = className(hwnd, name, name.length / 2)
    return length > 0 && !['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']
      .includes(name.toString('utf16le', 0, length * 2))
  }

  return (display: Rectangle) => {
    const active = foreground()
    if (covers(active, display)) return true
    // A video can keep playing on one monitor while the user works on another.
    const hit = at({ x: display.x + Math.floor(display.width / 2), y: display.y + Math.floor(display.height / 2) })
    const root = hit && ancestor(hit, 2) // GA_ROOT
    if (!root || (active && koffi.address(root) === koffi.address(active))) return false
    return covers(root, display)
  }
}
