/**
 * Foreground window detection + lock screen state.
 * Windows: PowerShell + user32.dll
 * macOS: NSWorkspace and optional AppleScript window titles
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { app } from 'electron'
import path from 'path'
import { getForegroundAppDarwin, type ForegroundApp } from './get-foreground-darwin'
export type { ForegroundApp } from './get-foreground-darwin'

const run = promisify(execFile)

export async function getForegroundApp(includeWindowTitle: boolean): Promise<ForegroundApp | null> {
  if (process.platform === 'darwin') {
    return getForegroundAppDarwin(includeWindowTitle)
  }
  return getForegroundAppWindows(includeWindowTitle)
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
