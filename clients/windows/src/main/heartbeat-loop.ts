import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { app, powerMonitor, systemPreferences } from 'electron'
import { deviceSource, getConfig, saveConfig } from './config-store'
import { localDateKey } from './activity-snapshot'
import { getForegroundApp } from './window-tracker'
import { clearInteractionMinutes, getInputCounts, getInteractionMinutes, resetInputCounts, setInputEnabled } from './input'
import { sendHeartbeat } from './heartbeat'
import { HeartbeatQueue } from './heartbeat-queue'
import { captureScreen } from './screenshot'
import { describeScreen } from './ai'
import { pushEnergyUpdate, fetchAndPushDailyInput, pushLevelUpdate } from './energy-push'

const IDLE_SECONDS = 5 * 60
type CaptureStatus = 'tracking' | 'paused' | 'locked' | 'suspended' | 'idle' | 'no-foreground'
export type PrivacyPause = 'half-hour' | 'manual' | 'resume'

let timer: ReturnType<typeof setInterval> | undefined
let locked = false
let suspended = false
let pause: number | 'manual' | null = null
let captureStatus: CaptureStatus = 'no-foreground'
let activeApp: string | undefined
let changeListener = () => {}
let controller = new AbortController()
let segment = randomUUID()
let tickCount = 0
let lastCaptured = 0
let capturing = false
let draining = false
let queue: HeartbeatQueue | undefined
let queueSource = ''

export function initializeCapture(onChange: () => void): void {
  pause = getConfig().privacyPause
  changeListener = onChange
  powerMonitor.on('lock-screen', () => { locked = true; interrupt() })
  powerMonitor.on('unlock-screen', () => { locked = false; void sample() })
  powerMonitor.on('suspend', () => { suspended = true; interrupt() })
  powerMonitor.on('resume', () => { suspended = false; void sample() })
}

export function getCaptureState() {
  return { status: captureStatus, pauseUntil: pause, activeApp }
}

export function setPrivacyPause(action: PrivacyPause) {
  pause = action === 'manual' ? 'manual' : action === 'half-hour' ? Date.now() + 30 * 60_000 : null
  interrupt()
  try {
    saveConfig({ privacyPause: pause })
  } catch (error) {
    console.warn('[heartbeat] could not save privacy pause:', (error as Error).message)
  }
  if (action === 'resume') void sample()
  changeListener()
  return getCaptureState()
}

function blocked(): CaptureStatus | null {
  if (pause === 'manual' || typeof pause === 'number' && pause > Date.now()) return 'paused'
  pause = null
  if (locked) return 'locked'
  if (suspended) return 'suspended'
  if (powerMonitor.getSystemIdleTime() >= IDLE_SECONDS) return 'idle'
  return null
}

function updateStatus(next: CaptureStatus, foreground?: string): void {
  setInputEnabled(next === 'tracking')
  if (captureStatus === next && activeApp === foreground) return
  captureStatus = next
  activeApp = foreground
  changeListener()
}

function interrupt(): void {
  controller.abort()
  controller = new AbortController()
  segment = randomUUID()
  tickCount = 0
  resetInputCounts()
  clearInteractionMinutes()
  updateStatus(blocked() ?? 'no-foreground')
}

export function startHeartbeatLoop(): void {
  if (timer) return
  const ms = Math.max(2, Math.min(20, getConfig().heartbeatInterval || 10)) * 1000
  timer = setInterval(sample, ms)
  void sample()
}

export function stopHeartbeatLoop(): void {
  clearInterval(timer)
  timer = undefined
  interrupt()
}

export function restartHeartbeatLoop(): void {
  stopHeartbeatLoop()
  startHeartbeatLoop()
}

function queueForSource(): HeartbeatQueue {
  const source = deviceSource(getConfig())
  if (!queue || source !== queueSource) {
    queue = new HeartbeatQueue(path.join(app.getPath('userData'), 'heartbeat-queue'), source)
    queueSource = source
    lastCaptured = queue.latestTimestamp()
  }
  return queue
}

async function sample(): Promise<void> {
  if (!timer) return
  const stop = blocked()
  if (stop) {
    if (captureStatus !== stop) interrupt()
    return
  }
  const pending = queueForSource()
  const signal = controller.signal
  void drain(pending, signal)
  if (capturing) return
  capturing = true
  try {
    const cfg = getConfig()
    const foreground = await getForegroundApp()
    if (signal.aborted) return
    const blockedAfterRead = blocked()
    if (!foreground || blockedAfterRead) {
      if (captureStatus !== 'no-foreground' || blockedAfterRead) interrupt()
      return
    }

    updateStatus('tracking', foreground.appName)
    const now = new Date()
    const timestamp = Math.floor(now.getTime() / 1000)
    if (timestamp <= lastCaptured) return
    const input = getInputCounts()
    const minutes = getInteractionMinutes(timestamp)
    const canReportMinutes = minutes && (minutes.length > 0 || process.platform !== 'darwin'
      || systemPreferences.isTrustedAccessibilityClient(false))
    resetInputCounts()
    clearInteractionMinutes()
    lastCaptured = timestamp

    let context: Awaited<ReturnType<typeof describeScreen>> = null
    if (cfg.anthropicApiKey && ++tickCount % Math.max(1, cfg.aiScreenshotEvery || 6) === 0) {
      const shot = await captureScreen()
      if (shot && !signal.aborted && !blocked()) {
        context = await describeScreen(shot, cfg.anthropicApiKey, cfg.aiModel, signal)
      }
    }
    if (signal.aborted) return
    if (blocked()) {
      interrupt()
      return
    }

    pending.enqueue({
      device_id: cfg.deviceId,
      device_name: cfg.deviceName,
      device_type: process.platform === 'darwin' ? 'macos' : 'windows',
      app_name: Array.from(foreground.appName).slice(0, 200).join(''),
      timestamp,
      segment_id: segment,
      input_date: localDateKey(now),
      input_events: input,
      ...(canReportMinutes ? { interaction_minutes: minutes } : {}),
      ...(cfg.includeWindowTitle && foreground.title ? { app_title: foreground.title.slice(0, 4096) } : {}),
      ...(context ? { ai_context: context } : {}),
    })
    void drain(pending, signal)
  } catch (error) {
    console.warn('[heartbeat] sample failed:', (error as Error).message)
    if (!signal.aborted) interrupt()
  } finally {
    capturing = false
  }
}

async function drain(pending: HeartbeatQueue, signal: AbortSignal): Promise<void> {
  if (draining || !pending.peek()) return
  draining = true
  let hadInput = false
  try {
    const cfg = getConfig()
    for (let item = pending.peek(); item && !signal.aborted && !blocked(); item = pending.peek()) {
      const result = await sendHeartbeat(cfg.serverUrl, cfg.apiKey, item, signal)
      if (result === 'retry' || signal.aborted) break
      pending.remove()
      if (result === 'accepted' && (item.input_events.keyboard || item.input_events.mouse)) hadInput = true
    }
  } finally {
    draining = false
  }
  if (hadInput && !signal.aborted && !blocked()) {
    void pushEnergyUpdate()
    void fetchAndPushDailyInput()
    void pushLevelUpdate()
  }
}
