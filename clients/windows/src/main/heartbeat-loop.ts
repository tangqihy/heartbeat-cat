import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { app, powerMonitor } from 'electron'
import { deviceSource, getConfig, saveConfig, type AppConfig } from './config-store'
import { isLockScreenApp, localDateKey } from './activity-snapshot'
import { getForegroundApp, readWindowsForeground, type ForegroundApp } from './window-tracker'
import { clearInteractionMinutes, isInputHookReady, resetInputCounts, setInputEnabled, takeInputBefore } from './input'
import { sendHeartbeat, type HeartbeatPayload, type SyncProblem } from './heartbeat'
import { HeartbeatQueue } from './heartbeat-queue'
import { pushEnergyUpdate, pushLevelUpdate } from './energy-push'
import { getMacInput } from './mac-input'
import { clearMacForegroundTitle } from './get-foreground-darwin'

const IDLE_SECONDS = 5 * 60
const MAX_FOREGROUND_GAP = 30
const MAX_RETRY_DELAY_MS = 60_000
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
let registrationProblem: () => 'registering' | 'unauthorized' | undefined = () => 'registering'
let controller = new AbortController()
let segment = randomUUID()
let lastCaptured = 0
let capturing = false
let captureAgain = false
let observation: (ForegroundApp & { inputReady: boolean }) | undefined
let draining = false
let queue: HeartbeatQueue | undefined
let queueSource = ''
let syncProblem: SyncProblem | undefined
let retryDelay = 0
let retryAfter = 0

export function initializeCapture(onChange: () => void, checkRegistration: typeof registrationProblem): void {
  pause = getConfig().privacyPause
  changeListener = onChange
  registrationProblem = checkRegistration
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
  return { ...status, syncProblem: registrationProblem() ?? syncProblem }
}

export function syncAfterRegistration(): void {
  if (timer && !blocked()) void drain(queueForSource(), controller.signal)
}

export function setPrivacyPause(action: PrivacyPause) {
  if (action !== 'resume') finishCurrentObservation()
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

// A pending desktop grab becomes invalid as soon as the session pauses.
export function replayGuard(): AbortSignal | undefined {
  if (timer && !blocked()) return controller.signal
}

function wakeFromIdle(): void {
  // The first input itself ends idle. Windows may update its idle clock just
  // after the hook fires. Never backfill the unattended interval.
  const stop = blocked()
  if (!timer || (stop && stop !== 'idle')) return
  const foreground = readWindowsForeground(getConfig().includeWindowTitle)
  if (!foreground || isLockScreenApp(foreground.appName)) return
  queueForSource()
  observation = { ...foreground, inputReady: isInputHookReady() }
  updateStatus('tracking', foreground.appName)
}

function updateStatus(next: CaptureStatus, foreground?: string): void {
  const wake = timer && next === 'idle' && process.platform === 'win32' ? wakeFromIdle : undefined
  setInputEnabled(next === 'tracking', Boolean(timer) && next === 'no-foreground', wake)
  if (captureStatus === next && activeApp === foreground) return
  captureStatus = next
  activeApp = foreground
  changeListener()
}

function interrupt(fallback: 'locked' | 'no-foreground' = 'no-foreground'): void {
  controller.abort()
  queue?.flushHistory()
  controller = new AbortController()
  segment = randomUUID()
  observation = undefined
  clearMacForegroundTitle()
  resetInputCounts()
  clearInteractionMinutes()
  updateStatus(blocked() ?? (captureStatus === 'locked' ? 'locked' : fallback))
}

export function startHeartbeatLoop(): void {
  if (timer) return
  timer = setInterval(sample, heartbeatInterval() * 1000)
  if (process.platform === 'win32') {
    foregroundPoll = setInterval(() => {
      const stop = blocked()
      if (stop) {
        if (captureStatus !== stop) closeBlockedObservation(stop)
        return
      }
      if (capturing) return
      const current = readWindowsForeground(false)
      if (!current || current.appName === observation?.appName) return
      // The OS lock event can arrive after the secure desktop takes focus.
      if (isLockScreenApp(current.appName)) {
        if (captureStatus !== 'locked') {
          finishCurrentObservation(current.observedAt)
          interrupt('locked')
        }
        return
      }
      void sample()
    }, 1000)
  }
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
  // Persist completed seconds locally before interrupt clears the input buckets.
  finishCurrentObservation()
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

export function saveCaptureSettings(patch: Partial<AppConfig>): AppConfig {
  const prev = getConfig()
  const next = { ...prev, ...patch }
  const changeSource = deviceSource(prev) !== deviceSource(next)
  // Commit completed seconds under the original device before changing queues.
  // Keep the current input bucket intact for display-only preferences.
  if (changeSource) finishCurrentObservation()
  const saved = saveConfig(patch)
  if (changeSource || prev.apiKey !== saved.apiKey || prev.heartbeatInterval !== saved.heartbeatInterval ||
      prev.includeWindowTitle !== saved.includeWindowTitle) {
    restartHeartbeatLoop()
  }
  return saved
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

function recordForegroundUntil(pending: HeartbeatQueue, end: number): void {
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
  for (let from = Math.max(start, lastCaptured); from < end;) {
    const date = new Date(from * 1000)
    const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() / 1000
    const to = Math.min(end, midnight)
    const day = localDateKey(date)
    const input = takeInputBefore(from, to)
    const observedInput = observation.inputReady && isInputHookReady()
    const latest: HeartbeatPayload = {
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
}

function finishCurrentObservation(until = Date.now()): void {
  if (!observation || !queue || queueSource !== deviceSource(getConfig())) return
  const pastIdleThreshold = Math.max(0, powerMonitor.getSystemIdleTime() - IDLE_SECONDS)
  recordForegroundUntil(queue, Math.floor(until / 1000) - pastIdleThreshold)
}

function closeBlockedObservation(status: CaptureStatus, until = Date.now()): void {
  if (status === 'idle' || status === 'locked') finishCurrentObservation(until)
  interrupt()
}

async function sample(): Promise<void> {
  if (!timer) return
  const stop = blocked()
  if (stop) {
    if (captureStatus !== stop) closeBlockedObservation(stop)
    return
  }
  if (captureStatus !== 'tracking' && captureStatus !== 'locked') updateStatus('no-foreground')
  const pending = queueForSource()
  const signal = controller.signal
  void drain(pending, signal)
  if (capturing) { captureAgain = true; return }
  capturing = true
  try {
    const cfg = getConfig()
    const readStarted = Date.now()
    const foreground = await getForegroundApp(cfg.includeWindowTitle)
    if (signal.aborted) return
    const blockedAfterRead = blocked()
    if (blockedAfterRead) {
      closeBlockedObservation(blockedAfterRead, readStarted)
      return
    }
    if (!foreground || isLockScreenApp(foreground.appName)) {
      // Preserve completed seconds without assigning a slow failed lookup to
      // the previous application. An unknown window cannot establish unlock.
      if (captureStatus !== 'locked') {
        finishCurrentObservation(readStarted)
        if (foreground || captureStatus !== 'no-foreground') interrupt(foreground ? 'locked' : 'no-foreground')
      }
      return
    }

    recordForegroundUntil(pending, Math.floor(foreground.observedAt / 1000))
    observation = { ...foreground, inputReady: isInputHookReady() }
    updateStatus('tracking', foreground.appName)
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
  // An unbound device can receive a valid receipt without crediting daily
  // input or gifts. Keep collecting locally until registration has succeeded.
  if (draining || captureStatus === 'locked' || registrationProblem() || performance.now() < retryAfter) return
  draining = true
  let hadInput = false
  try {
    const cfg = getConfig()
    while (!signal.aborted && !registrationProblem()) {
      const item = pending.peek()
      if (!item || blocked()) break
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
    pending.flushHistory()
    draining = false
  }
  if (hadInput && !signal.aborted && !blocked()) {
    void pushEnergyUpdate()
    void pushLevelUpdate()
  }
}
