import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { app, powerMonitor } from 'electron'
import { deviceSource, getConfig, saveConfig } from './config-store'
import { isLockScreenApp, localDateKey } from './activity-snapshot'
import { getForegroundApp, type ForegroundApp } from './window-tracker'
import { clearInteractionMinutes, isInputHookReady, resetInputCounts, setInputEnabled, takeInputBefore } from './input'
import { sendHeartbeat, type HeartbeatPayload, type SyncProblem } from './heartbeat'
import { HeartbeatQueue } from './heartbeat-queue'
import { captureScreen } from './screenshot'
import { describeScreen } from './ai'
import { pushEnergyUpdate, fetchAndPushDailyInput, pushLevelUpdate } from './energy-push'
import { getMacInput } from './mac-input'
import { clearMacForegroundTitle } from './get-foreground-darwin'

const IDLE_SECONDS = 5 * 60
const MAX_FOREGROUND_GAP = 30
const MAX_RETRY_DELAY_MS = 60_000
const SCREEN_DESCRIPTION_BUDGET_MS = 8_000
type CaptureStatus = 'tracking' | 'paused' | 'locked' | 'suspended' | 'idle' | 'no-foreground'
export type PrivacyPause = 'half-hour' | 'manual' | 'resume'

let timer: ReturnType<typeof setInterval> | undefined
let foregroundPoll: ReturnType<typeof setInterval> | undefined
let locked = false
let suspended = false
let inactiveSession = false
let pause: number | 'manual' | null = null
let captureStatus: CaptureStatus = 'no-foreground'
let activeApp: string | undefined
let changeListener = () => {}
let controller = new AbortController()
let segment = randomUUID()
let tickCount = 0
let lastCaptured = 0
let capturing = false
let captureAgain = false
let observation: (ForegroundApp & { inputReady: boolean }) | undefined
let pendingContext: HeartbeatPayload | undefined
let screenshotBusy = false
let draining = false
let queue: HeartbeatQueue | undefined
let queueSource = ''
let syncProblem: SyncProblem | undefined
let retryDelay = 0
let retryAfter = 0

export function initializeCapture(onChange: () => void): void {
  pause = getConfig().privacyPause
  changeListener = onChange
  powerMonitor.on('lock-screen', () => { finishCurrentObservation(); locked = true; interrupt() })
  powerMonitor.on('unlock-screen', () => { locked = false; void sample() })
  powerMonitor.on('suspend', () => { finishCurrentObservation(); suspended = true; interrupt() })
  powerMonitor.on('resume', () => { suspended = false; void sample() })
  if (process.platform === 'darwin') {
    powerMonitor.on('user-did-resign-active', () => { finishCurrentObservation(); inactiveSession = true; interrupt() })
    powerMonitor.on('user-did-become-active', () => { inactiveSession = false; void sample() })
  }
}

export function getCaptureState() {
  return { status: captureStatus, pauseUntil: pause, activeApp, inputReady: isInputHookReady() }
}

export function getHeartbeatSyncStatus() {
  const status = queueForSource().status()
  return { ...status, syncProblem }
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
  if (locked || inactiveSession) return 'locked'
  if (suspended) return 'suspended'
  const idleState = powerMonitor.getSystemIdleState(IDLE_SECONDS)
  if (idleState === 'locked') return 'locked'
  if (idleState === 'idle' || powerMonitor.getSystemIdleTime() >= IDLE_SECONDS) return 'idle'
  return null
}

function updateStatus(next: CaptureStatus, foreground?: string): void {
  setInputEnabled(next === 'tracking', Boolean(timer) && next === 'no-foreground')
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
  observation = undefined
  pendingContext = undefined
  clearMacForegroundTitle()
  resetInputCounts()
  clearInteractionMinutes()
  updateStatus(blocked() ?? 'no-foreground')
}

export function startHeartbeatLoop(): void {
  if (timer) return
  timer = setInterval(sample, heartbeatInterval() * 1000)
  if (process.platform === 'darwin') {
    foregroundPoll = setInterval(() => {
      if (!capturing && observation && !blocked() && getMacInput().foregroundName() !== observation.appName) void sample()
    }, 1000)
  }
  void sample()
}

function heartbeatInterval(): number {
  return Math.max(2, Math.min(20, getConfig().heartbeatInterval || 10))
}

export function stopHeartbeatLoop(): void {
  clearInterval(timer)
  clearInterval(foregroundPoll)
  timer = undefined
  foregroundPoll = undefined
  interrupt()
}

export function restartHeartbeatLoop(): void {
  stopHeartbeatLoop()
  clearSyncProblem()
  startHeartbeatLoop()
}

function queueForSource(): HeartbeatQueue {
  const source = deviceSource(getConfig())
  if (!queue || source !== queueSource) {
    queue = new HeartbeatQueue(path.join(app.getPath('userData'), 'heartbeat-queue'), source)
    queueSource = source
    lastCaptured = queue.latestTimestamp()
    clearSyncProblem()
  }
  return queue
}

function clearSyncProblem(): void {
  syncProblem = undefined
  retryAfter = 0
  retryDelay = 0
}

function deferSync(problem: SyncProblem): void {
  syncProblem = problem
  retryDelay = Math.min(MAX_RETRY_DELAY_MS, retryDelay ? retryDelay * 2 : 2_000)
  retryAfter = performance.now() + retryDelay
}

function recordForegroundUntil(pending: HeartbeatQueue, end: number): HeartbeatPayload | undefined {
  if (!observation) return
  const start = Math.floor(observation.observedAt / 1000)
  if (end <= start || end <= lastCaptured) return
  if (end - start > MAX_FOREGROUND_GAP) {
    // Missing observations cannot establish which app was active across the gap.
    takeInputBefore(start, end)
    segment = randomUUID()
    return
  }

  const cfg = getConfig()
  let latest: HeartbeatPayload | undefined
  for (let from = Math.max(start, lastCaptured); from < end;) {
    const date = new Date(from * 1000)
    const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() / 1000
    const to = Math.min(end, midnight)
    const day = localDateKey(date)
    const input = takeInputBefore(from, to)
    const observedInput = observation.inputReady && isInputHookReady()
    latest = {
      device_id: cfg.deviceId,
      device_name: cfg.deviceName,
      device_type: process.platform === 'darwin' ? 'macos' : 'windows',
      app_name: Array.from(observation.appName).slice(0, 200).join(''),
      timestamp: to,
      interval_start: from,
      segment_id: `${segment}-${day}`,
      input_date: day,
      input_events: input.counts,
      ...(observedInput || input.minutes.length ? { interaction_minutes: input.minutes } : {}),
      ...(cfg.includeWindowTitle && observation.title ? { app_title: observation.title.slice(0, 4096) } : {}),
    }
    pending.enqueue(latest)
    lastCaptured = to
    from = to
  }
  return latest
}

function finishCurrentObservation(): void {
  if (!observation || !queue || queueSource !== deviceSource(getConfig())) return
  const pastIdleThreshold = Math.max(0, powerMonitor.getSystemIdleTime() - IDLE_SECONDS)
  recordForegroundUntil(queue, Math.floor(Date.now() / 1000) - pastIdleThreshold)
}

function closeBlockedObservation(status: CaptureStatus): void {
  if (status === 'idle') finishCurrentObservation()
  interrupt()
}

async function addScreenshotDescription(pending: HeartbeatQueue, item: HeartbeatPayload, signal: AbortSignal): Promise<void> {
  screenshotBusy = true
  pendingContext = item
  const cfg = getConfig()
  const budget = AbortSignal.any([signal, AbortSignal.timeout(SCREEN_DESCRIPTION_BUDGET_MS)])
  const release = () => {
    if (pendingContext !== item) return
    pendingContext = undefined
    if (!signal.aborted) void drain(pending, signal)
  }
  budget.addEventListener('abort', release, { once: true })
  try {
    const shot = await captureScreen()
    if (!shot || budget.aborted || blocked() || observation?.appName !== item.app_name) return
    const context = await describeScreen(shot, cfg.anthropicApiKey, cfg.aiModel, budget)
    if (context && !budget.aborted && !blocked()) pending.attachContext(item, context)
  } catch (error) {
    if (!budget.aborted) console.warn('[heartbeat] screenshot description failed:', (error as Error).message)
  } finally {
    screenshotBusy = false
    budget.removeEventListener('abort', release)
    release()
  }
}

async function sample(): Promise<void> {
  if (!timer) return
  const stop = blocked()
  if (stop) {
    if (captureStatus !== stop) closeBlockedObservation(stop)
    return
  }
  if (captureStatus !== 'tracking') updateStatus('no-foreground')
  const pending = queueForSource()
  const signal = controller.signal
  void drain(pending, signal)
  if (capturing) { captureAgain = true; return }
  capturing = true
  try {
    const cfg = getConfig()
    const foreground = await getForegroundApp(cfg.includeWindowTitle)
    if (signal.aborted) return
    const blockedAfterRead = blocked()
    if (blockedAfterRead) {
      closeBlockedObservation(blockedAfterRead)
      return
    }
    if (!foreground || isLockScreenApp(foreground.appName)) {
      if (captureStatus !== 'no-foreground') interrupt()
      return
    }

    const latest = recordForegroundUntil(pending, Math.floor(foreground.observedAt / 1000))
    const sameApp = observation?.appName === foreground.appName
    observation = { ...foreground, inputReady: isInputHookReady() }
    updateStatus('tracking', foreground.appName)
    if (latest && cfg.anthropicApiKey && ++tickCount % Math.max(1, cfg.aiScreenshotEvery || 6) === 0 &&
        sameApp && !screenshotBusy && latest.input_date === localDateKey(new Date(foreground.observedAt))) {
      void addScreenshotDescription(pending, latest, signal)
    }
    void drain(pending, signal)
  } catch (error) {
    console.warn('[heartbeat] sample failed:', (error as Error).message)
    if (!signal.aborted) interrupt()
  } finally {
    capturing = false
    if (captureAgain) { captureAgain = false; void sample() }
  }
}

async function drain(pending: HeartbeatQueue, signal: AbortSignal): Promise<void> {
  if (draining || performance.now() < retryAfter || !pending.peek()) return
  draining = true
  let hadInput = false
  try {
    const cfg = getConfig()
    for (let item = pending.peek(); item && !signal.aborted && !blocked(); item = pending.peek()) {
      if (item.timestamp === pendingContext?.timestamp) break
      const result = await sendHeartbeat(cfg.serverUrl, cfg.apiKey, item, signal)
      if (signal.aborted) break
      if (result === 'retry' || result === 'unauthorized' || result === 'unexpected') {
        deferSync(result)
        break
      }
      clearSyncProblem()
      if (!pending.complete(item, result)) {
        deferSync('retry')
        break
      }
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
