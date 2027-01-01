/**
 * Input event counting — keyboard and mouse.
 * Filters key repeats: holding a key counts as one press until released.
 * uiohook-napi is loaded lazily to speed up app startup.
 */

import { getMacInput } from './mac-input'

let enabled = false
let showLocalFeedback = false
let hookReady = false
let wakeOnInput: (() => void) | undefined
let onInputCb: ((type: 'keyboard' | 'mouse', counted: boolean) => void) | null = null
let macHook: ReturnType<typeof getMacInput> | undefined
let hookModule: typeof import('uiohook-napi') | null = null

const pressedKeys = new Set<number>()
const inputBySecond = new Map<number, { keyboard: number; mouse: number; active: boolean }>()
const RECENT_MINUTES = 5

function markInteraction(kind?: 'keyboard' | 'mouse'): void {
  if (!enabled) return
  const second = Math.floor(Date.now() / 1000)
  const entry = inputBySecond.get(second) ?? { keyboard: 0, mouse: 0, active: true }
  entry.active = true
  if (kind) entry[kind]++
  inputBySecond.set(second, entry)
}

export function getInteractionMinutes(timestamp: number): number[] | undefined {
  if (!isInputHookReady()) return undefined
  const minute = Math.floor(timestamp / 60) * 60
  const minutes = new Set<number>()
  for (const [second, entry] of inputBySecond) {
    const bucket = Math.floor(second / 60) * 60
    if (entry.active && bucket <= minute && bucket >= minute - RECENT_MINUTES * 60) minutes.add(bucket)
  }
  return [...minutes]
}

export function clearInteractionMinutes(): void {
  for (const [second, entry] of inputBySecond) {
    entry.active = false
    if (!entry.keyboard && !entry.mouse) inputBySecond.delete(second)
  }
}

export function takeInputBefore(start: number, end: number) {
  const counts = { keyboard: 0, mouse: 0 }
  const minutes = new Set<number>()
  for (const [second, entry] of inputBySecond) {
    if (second >= end) continue
    inputBySecond.delete(second)
    if (second < start) continue
    counts.keyboard += entry.keyboard
    counts.mouse += entry.mouse
    if (entry.active) minutes.add(Math.floor(second / 60) * 60)
  }
  return { counts, minutes: [...minutes] }
}

function registerKeypress(): void {
  if (!enabled && !showLocalFeedback) return
  markInteraction('keyboard')
  onInputCb?.('keyboard', enabled)
}

function onKeydown(e: { keycode: number }): void {
  wakeOnInput?.()
  if (!enabled && !showLocalFeedback) return
  if (pressedKeys.has(e.keycode)) {
    markInteraction()
    return
  }
  pressedKeys.add(e.keycode)
  registerKeypress()
}

function onKeyup(e: { keycode: number }): void {
  pressedKeys.delete(e.keycode)
}

function onMousedown(): void {
  wakeOnInput?.()
  if (!enabled && !showLocalFeedback) return
  markInteraction('mouse')
  onInputCb?.('mouse', enabled)
}

export function setInputCallback(cb: (type: 'keyboard' | 'mouse', counted: boolean) => void): void {
  onInputCb = cb
}

export async function startInputHook(): Promise<void> {
  if (process.platform === 'darwin') {
    macHook ??= getMacInput()
    macHook.stop()
    hookReady = macHook.start(kind => {
      if (kind === 1) registerKeypress()
      else if (kind === 2) onMousedown()
      else markInteraction()
    })
    return
  }

  const module = await import('uiohook-napi')
  const { uIOhook } = module
  uIOhook.start()
  hookModule = module
  uIOhook.on('keydown', onKeydown as any)
  uIOhook.on('keyup', onKeyup as any)
  uIOhook.on('mousedown', onMousedown)
  uIOhook.on('mousemove', onPointerActivity)
  uIOhook.on('wheel', onPointerActivity)
  hookReady = true
}

export function isInputHookReady(): boolean {
  return hookReady && (macHook?.active() ?? true)
}

export function setInputEnabled(next: boolean, localFeedback = false, wake?: () => void): void {
  wakeOnInput = wake
  if (enabled === next && showLocalFeedback === localFeedback) return
  enabled = next
  showLocalFeedback = localFeedback
  if (!enabled) {
    resetInputCounts()
    clearInteractionMinutes()
    pressedKeys.clear()
  }
}

export function getInputCounts(): { keyboard: number; mouse: number } {
  const counts = { keyboard: 0, mouse: 0 }
  for (const entry of inputBySecond.values()) {
    counts.keyboard += entry.keyboard
    counts.mouse += entry.mouse
  }
  return counts
}

export function resetInputCounts(): void {
  for (const [second, entry] of inputBySecond) {
    entry.keyboard = 0
    entry.mouse = 0
    if (!entry.active) inputBySecond.delete(second)
  }
}

function onPointerActivity(): void { wakeOnInput?.(); markInteraction() }

export function stopInputHook(): void {
  wakeOnInput = undefined
  macHook?.stop()
  clearInteractionMinutes()
  pressedKeys.clear()
  hookReady = false
  if (!hookModule) return
  const { uIOhook } = hookModule
  uIOhook.off('keydown', onKeydown as any)
  uIOhook.off('keyup', onKeyup as any)
  uIOhook.off('mousedown', onMousedown)
  uIOhook.off('mousemove', onPointerActivity)
  uIOhook.off('wheel', onPointerActivity)
  uIOhook.stop()
  hookModule = null
}
