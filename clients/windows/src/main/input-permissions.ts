import { shell } from 'electron'
import { isInputHookReady, startInputHook, stopInputHook } from './input'

const settingsPane = 'x-apple.systempreferences:com.apple.preference.security?'
let coreGraphics: ReturnType<typeof import('koffi').load> | undefined
let starting: Promise<void> | undefined

function listenEventAccess(name: 'CGPreflightListenEventAccess' | 'CGRequestListenEventAccess'): boolean {
  const koffi: typeof import('koffi') = require('koffi')
  coreGraphics ??= koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  return coreGraphics.func(name, 'bool', [])()
}

export function readMacPermissions() {
  try {
    return { inputMonitoring: listenEventAccess('CGPreflightListenEventAccess') }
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
      listenEventAccess('CGRequestListenEventAccess')
    } catch (error) {
      console.error('[input] could not request Input Monitoring:', error)
    }
    await shell.openExternal(settingsPane + 'Privacy_ListenEvent')
  }
  return refreshInputHook()
}
