/**
 * Foreground window detection + lock screen state.
 * Windows: user32.dll, with the PowerShell collector as a fallback
 * macOS: NSWorkspace and optional Accessibility window titles
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { app } from 'electron'
import path from 'path'
import { getForegroundAppDarwin, type ForegroundApp } from './get-foreground-darwin'
export type { ForegroundApp } from './get-foreground-darwin'

const run = promisify(execFile)

function windowsReader() {
  const koffi: typeof import('koffi') = require('koffi')
  const user = koffi.load('user32.dll')
  const kernel = koffi.load('kernel32.dll')
  const foreground = user.func('GetForegroundWindow', 'void *', [])
  const owner = user.func('GetWindowThreadProcessId', 'uint32', ['void *', 'void *'])
  const text = user.func('GetWindowTextW', 'int', ['void *', 'void *', 'int'])
  const open = kernel.func('OpenProcess', 'void *', ['uint32', 'int', 'uint32'])
  const image = kernel.func('QueryFullProcessImageNameW', 'int', ['void *', 'uint32', 'void *', 'void *'])
  const close = kernel.func('CloseHandle', 'int', ['void *'])
  const pid = Buffer.alloc(4), size = Buffer.alloc(4), buffer = Buffer.alloc(4096)
  let last: { window: bigint; pid: number; appName: string; until: number } | undefined
  return (includeTitle: boolean): ForegroundApp | null => {
    const hwnd = foreground()
    const observedAt = Date.now()
    if (!hwnd || !owner(hwnd, pid)) return null
    const id = pid.readUInt32LE(), window = koffi.address(hwnd), now = performance.now()
    // Keep only the executable name. Titles, timestamps and process handles
    // must never be reused for a later observation.
    if (!last || last.pid !== id || last.window !== window || now >= last.until) {
      const handle = open(0x1000, 0, id) // PROCESS_QUERY_LIMITED_INFORMATION
      if (!handle) return null
      try {
        size.writeUInt32LE(buffer.length / 2)
        if (!image(handle, 0, buffer, size)) return null
        const appName = path.win32.parse(buffer.toString('utf16le', 0, size.readUInt32LE() * 2)).name
        if (!appName) return null
        last = { window, pid: id, appName, until: now + 10_000 }
      } finally { close(handle) }
    }
    let title = ''
    if (includeTitle) {
      const length = text(hwnd, buffer, 512)
      const current = foreground()
      if (length && current && koffi.address(current) === window) {
        title = buffer.toString('utf16le', 0, length * 2)
      }
    }
    return { appName: last.appName, title, observedAt }
  }
}

let reader: ReturnType<typeof windowsReader> | null | undefined
export function readWindowsForeground(includeTitle: boolean): ForegroundApp | null {
  if (process.platform !== 'win32') return null
  try {
    if (reader === undefined) reader = windowsReader()
    return reader?.(includeTitle) ?? null
  } catch {
    reader = null
    return null
  }
}

export async function getForegroundApp(includeWindowTitle: boolean): Promise<ForegroundApp | null> {
  if (process.platform === 'darwin') {
    return getForegroundAppDarwin(includeWindowTitle)
  }
  return readWindowsForeground(includeWindowTitle) ?? getForegroundAppWindows(includeWindowTitle)
}

async function getForegroundAppWindows(includeWindowTitle: boolean): Promise<ForegroundApp | null> {
  const PS_SCRIPT = app.isPackaged
    ? path.join(process.resourcesPath, 'get-foreground.ps1')
    : path.join(app.getAppPath(), 'src', 'main', 'get-foreground.ps1')

  try {
    const { stdout } = await run('powershell', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', PS_SCRIPT,
      ...(includeWindowTitle ? ['-IncludeWindowTitle'] : []),
    ], { timeout: 5000, encoding: 'utf-8', windowsHide: true })
    const parsed = JSON.parse(stdout.trim()) as ForegroundApp
    if (!parsed.appName || !Number.isFinite(parsed.observedAt)) return null
    return parsed
  } catch {
    return null
  }
}
