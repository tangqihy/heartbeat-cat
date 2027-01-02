/**
 * NSWorkspace supplies the active app. Window titles are read only when enabled.
 */
import { systemPreferences } from 'electron'
import { isLockScreenApp } from './activity-snapshot'
import { getMacInput } from './mac-input'

export interface ForegroundApp {
  appName: string
  title: string
  observedAt: number
}

export function readMacForeground(): ForegroundApp | null {
  const appName = getMacInput().foregroundName()
  return appName ? { appName, title: '', observedAt: Date.now() } : null
}

export async function getForegroundAppDarwin(includeWindowTitle: boolean) {
  const app = readMacForeground()
  if (app && includeWindowTitle && !isLockScreenApp(app.appName) && systemPreferences.isTrustedAccessibilityClient(false)) {
    app.title = await getMacInput().foregroundTitle()
  }
  return app
}
