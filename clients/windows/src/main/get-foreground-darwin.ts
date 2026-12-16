/**
 * NSWorkspace supplies the active app. Window titles are read only when enabled.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isLockScreenApp } from './activity-snapshot'
import { getMacInput } from './mac-input'

export interface ForegroundApp {
  appName: string
  title: string
  observedAt: number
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
let titleLookup: Promise<void> | undefined
let cachedTitle: { appName: string; title: string; at: number } | undefined
let titlesEnabled = false
let titleGeneration = 0

export function clearMacForegroundTitle(): void {
  titleGeneration++
  cachedTitle = undefined
}

export function getForegroundAppDarwin(includeWindowTitle: boolean): ForegroundApp | null {
  if (!includeWindowTitle && titlesEnabled) clearMacForegroundTitle()
  titlesEnabled = includeWindowTitle
  const appName = getMacInput().foregroundName()
  const observedAt = Date.now()
  if (!appName) return null
  if (!includeWindowTitle || isLockScreenApp(appName)) return { appName, title: '', observedAt }

  const title = cachedTitle?.appName === appName && observedAt - cachedTitle.at < 30_000 ? cachedTitle.title : ''
  if (!titleLookup) {
    const generation = titleGeneration
    titleLookup = lookupTitle(appName, generation).finally(() => { titleLookup = undefined })
  }
  return { appName, title, observedAt }
}

async function lookupTitle(appName: string, generation: number): Promise<void> {
  try {
    const { stdout } = await run('osascript', ['-e', APPLESCRIPT], {
      timeout: 5000,
      encoding: 'utf-8',
    })

    const parts = stdout.trim().split('|||')
    if (generation === titleGeneration && parts[0]?.trim() === appName) {
      cachedTitle = { appName, title: parts.slice(1).join('|||').trim(), at: Date.now() }
    }
  } catch {
    if (generation === titleGeneration) cachedTitle = undefined
  }
}
