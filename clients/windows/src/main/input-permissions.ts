import { shell, systemPreferences } from 'electron'
import { isInputHookReady, startInputHook, stopInputHook } from './input'

const settingsPane = 'x-apple.systempreferences:com.apple.preference.security?'
let coreGraphics: ReturnType<typeof import('koffi').load> | undefined
let starting: Promise<void> | undefined

function coreGraphicsAccess(name: 'CGPreflightListenEventAccess' | 'CGRequestListenEventAccess' | 'CGRequestScreenCaptureAccess'): boolean {
  const koffi: typeof import('koffi') = require('koffi')
  coreGraphics ??= koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  return coreGraphics.func(name, 'bool', [])()
}

export function screenAllowed() {
  return process.platform !== 'darwin' || systemPreferences.getMediaAccessStatus('screen') === 'granted'
}

export async function requestScreenAccess() {
  if (screenAllowed()) return true
  coreGraphicsAccess('CGRequestScreenCaptureAccess')
  if (screenAllowed()) return true
  await shell.openExternal(settingsPane + 'Privacy_ScreenCapture')
  return false
}

export async function openTitlePermission() {
  if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
    systemPreferences.isTrustedAccessibilityClient(true)
  }
}

export function readMacPermissions() {
  try {
    return { inputMonitoring: coreGraphicsAccess('CGPreflightListenEventAccess') }
  } catch (error) {
    console.error('[input] could not check Input Monitoring:', error)
    return { inputMonitoring: null }
  }
}

export async function refreshInputHook() {
  const mac = process.platform === 'darwin' ? readMacPermissions() : null
  if (mac?.inputMonitoring === false) stopInputHook()
  if ((!mac || mac.inputMonitoring) && !isInputHookReady()) {
    starting ??= startInputHook().catch(error => {
      console.error('[input] hook init failed:', error)
    }).finally(() => { starting = undefined })
    await starting
  }
  return { mac, ready: isInputHookReady() }
}

export async function openInputPermission() {
  if (process.platform !== 'darwin') return refreshInputHook()

  if (readMacPermissions().inputMonitoring !== true) {
    try {
      coreGraphicsAccess('CGRequestListenEventAccess')
    } catch (error) {
      console.error('[input] could not request Input Monitoring:', error)
    }
    await shell.openExternal(settingsPane + 'Privacy_ListenEvent')
  }
  return refreshInputHook()
}
