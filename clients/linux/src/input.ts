/**
 * Input event counting via uiohook-napi (X11-based).
 *
 * PRIVACY: Records event counts and occupied minute buckets. No keycodes,
 * coordinates, button identities, per-event timestamps or content are stored.
 *
 * NOTE: In Steam Deck Gaming Mode, input events go through Gamescope
 * (Wayland), bypassing the X11 hook entirely. Counts will be 0 during
 * gameplay — this is expected and harmless. Desktop Mode works fully.
 */
import { uIOhook } from 'uiohook-napi'

let keyboardCount = 0
let mouseCount    = 0
let hookActive    = false

const interactionMinutes = new Set<number>()
const RECENT_MINUTES = 5

function markInteraction(): void {
  const minute = Math.floor(Date.now() / 60_000) * 60
  if (interactionMinutes.has(minute)) return
  interactionMinutes.add(minute)
  for (const entry of interactionMinutes) {
    if (entry < minute - RECENT_MINUTES * 60) interactionMinutes.delete(entry)
  }
}

export function getInteractionMinutes(timestamp: number): number[] | undefined {
  const wayland = process.env.XDG_SESSION_TYPE?.toLowerCase() === 'wayland'
    || process.env.XDG_CURRENT_DESKTOP?.toLowerCase().includes('gamescope')
  if (!hookActive || wayland) return undefined
  const minute = Math.floor(timestamp / 60) * 60
  return [...interactionMinutes].filter(entry => entry <= minute && entry >= minute - RECENT_MINUTES * 60)
}

export function acknowledgeInteractionMinutes(minutes: number[]): void {
  for (const entry of minutes) interactionMinutes.delete(entry)
}

export function startInputHook(): void {
  // uiohook-napi requires DISPLAY on Linux
  if (!process.env.DISPLAY) {
    process.env.DISPLAY = ':0'
  }

  try {
    uIOhook.on('keydown', () => { keyboardCount++; markInteraction() })
    uIOhook.on('mousedown', () => { mouseCount++; markInteraction() })
    uIOhook.on('mousemove', markInteraction)
    uIOhook.on('wheel', markInteraction)
    uIOhook.start()
    hookActive = true
    console.log('[input] Hook started — keyboard + mouse counting active')
  } catch (err) {
    // Common in Gaming Mode (no accessible X11 server) — not fatal
    console.warn('[input] Hook unavailable (Gaming Mode or no X11 display). Counts will be 0.')
    if (process.env.DEBUG) console.warn('[input]', (err as Error).message)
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
  if (hookActive) uIOhook.stop()
}
