/**
 * Heartbeat Linux/Steam Deck client — main loop
 *
 * Works in both Steam Deck modes:
 *   Gaming Mode  → detects running games via /proc SteamAppId scan
 *   Desktop Mode → detects active window via xdotool
 *
 * Setup:
 *   cp .env.example .env
 *   npm install
 *   npm start
 *
 * Auto-start (systemd):
 *   cp heartbeat.service ~/.config/systemd/user/
 *   systemctl --user enable --now heartbeat
 */
import 'dotenv/config'
import { acknowledgeInteractionMinutes, getInteractionMinutes, startInputHook, getInputCounts, resetInputCounts, stopInputHook } from './input'
import { getForegroundApp } from './window'
import { sendHeartbeat }    from './heartbeat'

// ── Config ────────────────────────────────────────────────────────────────
const DEVICE_ID   = process.env.DEVICE_ID   ?? 'linux-device'
const DEVICE_NAME = process.env.DEVICE_NAME ?? 'Linux Device'
const INTERVAL_MS = Number(process.env.HEARTBEAT_INTERVAL ?? 10) * 1_000

// ── State ─────────────────────────────────────────────────────────────────
let ticking = false

// ── Main tick ─────────────────────────────────────────────────────────────
async function tick(): Promise<void> {

  const app = await getForegroundApp()
  if (!app) return

  const timestamp = Math.floor(Date.now() / 1000)
  const inputCounts = getInputCounts()
  const minutes = getInteractionMinutes(timestamp)
  resetInputCounts()

  const accepted = await sendHeartbeat({
    device_id:    DEVICE_ID,
    device_name:  DEVICE_NAME,
    device_type:  'linux',
    app_name:     app.appName,
    timestamp,
    ...(process.env.INCLUDE_WINDOW_TITLE === 'true' && app.title ? { app_title: app.title.slice(0, 4096) } : {}),
    input_events: inputCounts,
    ...(minutes ? { interaction_minutes: minutes } : {}),
  })
  if (accepted && minutes) acknowledgeInteractionMinutes(minutes)
}

// ── Startup ───────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  console.log(`
╔══════════════════════════════════════════╗
║       My Heartbeat — Linux / Steam Deck  ║
╠══════════════════════════════════════════╣
║  Device  : ${DEVICE_NAME.padEnd(30)}║
║  ID      : ${DEVICE_ID.padEnd(30)}║
║  Interval: every ${String(INTERVAL_MS / 1000).padEnd(3)}s               ║
╠══════════════════════════════════════════╣
║  Window detection:                       ║
║    1. Steam game  (/proc SteamAppId)     ║
║    2. xdotool     (X11 / Gamescope)      ║
╚══════════════════════════════════════════╝
  `.trim())

  if (!Number.isInteger(INTERVAL_MS / 1000) || INTERVAL_MS < 2000 || INTERVAL_MS > 20_000) {
    throw new Error('HEARTBEAT_INTERVAL must be an integer between 2 and 20 seconds')
  }
  startInputHook()

  await tick()
  const timer = setInterval(async () => {
    if (ticking) return
    ticking = true
    try {
      await tick()
    } catch (error) {
      console.warn('[heartbeat] sample failed:', (error as Error).message)
    } finally {
      ticking = false
    }
  }, INTERVAL_MS)

  const shutdown = (): void => {
    clearInterval(timer)
    stopInputHook()
    console.log('\n[heartbeat] Stopped.')
    process.exit(0)
  }
  process.on('SIGINT',  shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((err) => {
  console.error('[heartbeat] Fatal error:', err)
  process.exit(1)
})
