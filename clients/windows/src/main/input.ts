/**
 * Input event counting — keyboard and mouse.
 * Filters key repeats: holding a key counts as one press until released.
 * uiohook-napi is loaded lazily to speed up app startup.
 */

let enabled = false
let hookReady = false
let keyboardCount = 0
let mouseCount    = 0
let onInputCb: ((type: 'keyboard' | 'mouse') => void) | null = null
let hookModule: typeof import('uiohook-napi') | null = null

const pressedKeys = new Set<number>()
const interactionMinutes = new Set<number>()
const RECENT_MINUTES = 5

function markInteraction(): void {
  if (!enabled) return
  const minute = Math.floor(Date.now() / 60_000) * 60
  if (interactionMinutes.has(minute)) return
  interactionMinutes.add(minute)
  for (const entry of interactionMinutes) {
    if (entry < minute - RECENT_MINUTES * 60) interactionMinutes.delete(entry)
  }
}

export function getInteractionMinutes(timestamp: number): number[] | undefined {
  if (!hookReady) return undefined
  const minute = Math.floor(timestamp / 60) * 60
  return [...interactionMinutes].filter(entry => entry <= minute && entry >= minute - RECENT_MINUTES * 60)
}

export function clearInteractionMinutes(): void {
  interactionMinutes.clear()
}

function onKeydown(e: { keycode: number }): void {
  if (!enabled) return
  markInteraction()
  if (pressedKeys.has(e.keycode)) return
  pressedKeys.add(e.keycode)
  keyboardCount++
  onInputCb?.('keyboard')
}

function onKeyup(e: { keycode: number }): void {
  pressedKeys.delete(e.keycode)
}

function onMousedown(): void {
  if (!enabled) return
  mouseCount++
  markInteraction()
  onInputCb?.('mouse')
}

export function setInputCallback(cb: (type: 'keyboard' | 'mouse') => void): void {
  onInputCb = cb
}

export async function startInputHook(): Promise<void> {
  hookModule = await import('uiohook-napi')
  const { uIOhook } = hookModule
  uIOhook.on('keydown', onKeydown as any)
  uIOhook.on('keyup', onKeyup as any)
  uIOhook.on('mousedown', onMousedown)
  uIOhook.on('mousemove', markInteraction)
  uIOhook.on('wheel', markInteraction)
  uIOhook.start()
  hookReady = true
}

export function isInputHookReady(): boolean {
  return hookReady
}

export function setInputEnabled(next: boolean): void {
  if (enabled === next) return
  enabled = next
  if (!enabled) {
    resetInputCounts()
    clearInteractionMinutes()
    pressedKeys.clear()
  }
}

export function getInputCounts(): { keyboard: number; mouse: number } {
  return { keyboard: keyboardCount, mouse: mouseCount }
}

export function resetInputCounts(): void {
  keyboardCount = 0
  mouseCount    = 0
}

export function stopInputHook(): void {
  if (!hookModule) return
  const { uIOhook } = hookModule
  uIOhook.off('keydown', onKeydown as any)
  uIOhook.off('keyup', onKeyup as any)
  uIOhook.off('mousedown', onMousedown)
  uIOhook.off('mousemove', markInteraction)
  uIOhook.off('wheel', markInteraction)
  clearInteractionMinutes()
  pressedKeys.clear()
  uIOhook.stop()
  hookReady = false
}
