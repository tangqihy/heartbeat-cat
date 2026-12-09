/**
 * macOS foreground app detection using AppleScript (osascript).
 * Returns the name and window title of the frontmost application.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

export interface ForegroundApp {
  appName: string
  title: string
}

const APPLESCRIPT = `
tell application "System Events"
  set frontApp to first application process whose frontmost is true
  set appName to name of frontApp
  set windowTitle to ""
  try
    set windowTitle to name of front window of frontApp
  end try
  return appName & "|||" & windowTitle
end tell
`

const run = promisify(execFile)

export async function getForegroundAppDarwin(): Promise<ForegroundApp | null> {
  try {
    const { stdout } = await run('osascript', ['-e', APPLESCRIPT], {
      timeout: 5000,
      encoding: 'utf-8',
    })

    const parts = stdout.trim().split('|||')
    const appName = (parts[0] || '').trim()
    const title = (parts[1] || '').trim()

    if (!appName) return null
    return { appName, title }
  } catch {
    return null
  }
}
