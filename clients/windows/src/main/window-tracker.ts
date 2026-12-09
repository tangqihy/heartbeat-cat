/**
 * Foreground window detection + lock screen state.
 * Windows: PowerShell + user32.dll
 * macOS: AppleScript (osascript)
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { app } from 'electron'
import path from 'path'
import { getForegroundAppDarwin } from './get-foreground-darwin'

export interface ForegroundApp {
  appName: string
  title:   string
}

const run = promisify(execFile)

export async function getForegroundApp(): Promise<ForegroundApp | null> {
  if (process.platform === 'darwin') {
    return getForegroundAppDarwin()
  }
  return getForegroundAppWindows()
}

async function getForegroundAppWindows(): Promise<ForegroundApp | null> {
  const PS_SCRIPT = app.isPackaged
    ? path.join(process.resourcesPath, 'get-foreground.ps1')
    : path.join(app.getAppPath(), 'src', 'main', 'get-foreground.ps1')

  try {
    const { stdout } = await run('powershell', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', PS_SCRIPT,
    ], { timeout: 5000, encoding: 'utf-8', windowsHide: true })
    const parsed = JSON.parse(stdout.trim()) as { appName: string; title: string }
    if (!parsed.appName) return null
    return parsed
  } catch {
    return null
  }
}
