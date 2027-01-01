const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { EventEmitter } = require('node:events')

async function setup(t, start = 1798647420) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-pause-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
  t.after(() => Object.defineProperty(process, 'platform', platform))
  function stub(name, exports) {
    const key = require.resolve(name)
    const saved = require.cache[key]
    require.cache[key] = { exports }
    t.after(() => { if (saved) require.cache[key] = saved; else delete require.cache[key] })
  }
  for (const name of ['input', 'config-store', 'heartbeat-loop', 'energy-push', 'bongo-api']) {
    const key = require.resolve('../dist/main/' + name)
    t.after(() => { delete require.cache[key] })
  }
  const hook = Object.assign(new EventEmitter(), { start() {}, stop() {} })
  stub('uiohook-napi', { uIOhook: hook })
  let idle = true
  const powerMonitor = Object.assign(new EventEmitter(), {
    getSystemIdleState: () => idle ? 'idle' : 'active',
    getSystemIdleTime: () => idle ? 360 : 0,
  })
  stub('electron', {
    app: { getPath: () => dir },
    powerMonitor,
  })
  let now = start
  t.mock.method(Date, 'now', () => now * 1000)
  let foreground = 'Editor'
  const read = () => foreground && { appName: foreground, observedAt: Date.now() }
  const tracker = { getForegroundApp: async () => read(), readWindowsForeground: read }
  stub('../dist/main/window-tracker', tracker)
  const intervals = new Map()
  t.mock.method(global, 'setInterval', (fn, delay) => {
    intervals.set(delay, fn)
    return { delay }
  })
  const sent = []
  stub('../dist/main/heartbeat', { sendHeartbeat: async (url, key, row) => {
    sent.push({ url, row })
    return 'accepted'
  } })
  const input = require('../dist/main/input')
  const loop = require('../dist/main/heartbeat-loop')
  const { HeartbeatQueue } = require('../dist/main/heartbeat-queue')
  const { deviceSource, getConfig } = require('../dist/main/config-store')
  let problem = 'registering'
  loop.initializeCapture(() => {}, () => problem)
  await input.startInputHook()
  t.after(() => { loop.stopHeartbeatLoop(); input.stopInputHook() })
  return {
    loop, input, hook, powerMonitor, start, sent, tracker,
    foreground(name) { foreground = name },
    async poll() { intervals.get(1000)(); await new Promise(setImmediate) },
    sample() { return intervals.get(getConfig().heartbeatInterval * 1000)() },
    queue: () => new HeartbeatQueue(path.join(dir, 'heartbeat-queue'), deviceSource(getConfig())),
    advance(seconds) { now += seconds },
    wake() { idle = false },
    register(status) { problem = status; loop.syncAfterRegistration() },
  }
}

test('a missing foreground preserves prior input, excludes fallback delay and recovers on the next Windows poll', async t => {
  const { loop, hook, input, start, advance, wake, tracker, foreground, sample, poll, queue } = await setup(t)
  const feedback = []
  input.setInputCallback((kind, counted) => feedback.push([kind, counted]))
  wake()
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  hook.emit('keydown', { keycode: 10 })
  advance(4)
  foreground(null)
  const read = tracker.getForegroundApp
  tracker.getForegroundApp = async () => { advance(3); return null }
  await sample()
  tracker.getForegroundApp = read
  assert.equal(loop.getCaptureState().status, 'no-foreground')
  hook.emit('mousedown')
  advance(2)
  foreground('Notes')
  await poll()
  assert.equal(loop.getCaptureState().activeApp, 'Notes')
  hook.emit('mousedown')
  advance(3)
  loop.stopHeartbeatLoop()
  assert.deepEqual(feedback, [['keyboard', true], ['mouse', false], ['mouse', true]])
  const rows = queue()
  for (const [app, from, to, keyboard, mouse] of [['Editor', 0, 4, 1, 0], ['Notes', 9, 12, 0, 1]]) {
    const row = rows.peek()
    assert.equal(row.app_name, app)
    assert.equal(row.interval_start, start + from)
    assert.equal(row.timestamp, start + to)
    assert.deepEqual(row.input_events, { keyboard, mouse })
    assert.equal(rows.complete(row, 'accepted'), true)
  }
  assert.equal(rows.status().pending, 0)
})

test('Windows lock applications suppress local feedback before the OS lock signal and until a real app returns', async t => {
  const { loop, hook, input, advance, wake, foreground, sample, poll, queue } = await setup(t)
  const feedback = []
  input.setInputCallback((kind, counted) => feedback.push([kind, counted]))
  wake()
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  hook.emit('mousedown')
  advance(3)
  foreground('LockApp')
  await poll()
  assert.equal(loop.getCaptureState().status, 'locked')
  for (const name of ['LogonUI', null]) {
    advance(5)
    foreground(name)
    await sample()
    hook.emit('keydown', { keycode: 41 })
    hook.emit('mousedown')
    assert.equal(loop.getCaptureState().status, 'locked')
  }
  foreground('Editor')
  await poll()
  assert.equal(loop.getCaptureState().status, 'tracking')
  hook.emit('keydown', { keycode: 41 })
  assert.deepEqual(feedback, [['mouse', true], ['keyboard', true]])
  assert.equal(queue().status().pending, 1)
  assert.deepEqual(queue().peek().input_events, { keyboard: 0, mouse: 1 })
})

test('a system lock found by polling before the power event preserves input once and defers sync', async t => {
  const { loop, hook, powerMonitor, sent, advance, wake, poll, register, queue } = await setup(t)
  wake()
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  hook.emit('mousedown')
  advance(4)
  powerMonitor.getSystemIdleState = () => 'locked'
  await poll()
  assert.equal(loop.getCaptureState().status, 'locked')
  assert.equal(queue().status().pending, 1)
  powerMonitor.emit('lock-screen')
  powerMonitor.getSystemIdleState = () => 'active'
  hook.emit('mousedown')
  advance(20)
  register()
  assert.deepEqual(sent, [])
  powerMonitor.emit('unlock-screen')
  await new Promise(setImmediate)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].row.timestamp - sent[0].row.interval_start, 4)
  assert.deepEqual(sent[0].row.input_events, { keyboard: 0, mouse: 1 })
})

test('pause and quit persist completed seconds before the next heartbeat, without recording paused input', async t => {
  const { loop, hook, start, wake, advance, queue: readQueue } = await setup(t)
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  assert.equal(loop.getCaptureState().status, 'idle')
  hook.emit('keydown', { keycode: 1 })
  wake()
  assert.equal(loop.getCaptureState().status, 'tracking')
  advance(2)
  loop.setPrivacyPause('manual')
  hook.emit('mousedown')
  advance(2)
  loop.setPrivacyPause('resume')
  await new Promise(setImmediate)
  hook.emit('mousedown')
  advance(2)
  loop.stopHeartbeatLoop()
  const queue = readQueue()
  assert.equal(queue.status().pending, 2)
  for (const [offset, keyboard, mouse] of [[0, 1, 0], [4, 0, 1]]) {
    const row = queue.peek()
    assert.equal(row.interval_start, start + offset)
    assert.equal(row.timestamp, start + offset + 2)
    assert.deepEqual(row.input_events, { keyboard, mouse })
    assert.deepEqual(row.interaction_minutes, [start])
    assert.ok(queue.complete(row, 'accepted'))
  }
})

test('unbound offline input spans local midnight and syncs once after registration', async t => {
  const midnight = new Date(2027, 0, 1).getTime() / 1000
  const { loop, hook, sent, wake, advance, register } = await setup(t, midnight - 2)
  wake()
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  hook.emit('keydown', { keycode: 2 })
  loop.saveCaptureSettings({ showBongoCat: false })
  hook.emit('keydown', { keycode: 2 }) // key repeat spanning display-only change
  advance(2)
  hook.emit('mousedown')
  advance(3)
  loop.restartHeartbeatLoop()
  await new Promise(setImmediate)
  assert.equal(loop.getHeartbeatSyncStatus().pending, 2)
  assert.equal(loop.getHeartbeatSyncStatus().syncProblem, 'registering')
  register('unauthorized')
  assert.equal(loop.getHeartbeatSyncStatus().syncProblem, 'unauthorized')
  assert.deepEqual(sent, [])
  register()
  register()
  await new Promise(setImmediate)
  assert.equal(loop.getHeartbeatSyncStatus().pending, 0)
  assert.deepEqual(sent.map(({row}) => [row.input_date, row.interval_start, row.timestamp, row.input_events, row.interaction_minutes]), [
    ['2026-12-31', midnight - 2, midnight, { keyboard: 1, mouse: 0 }, [midnight - 60]],
    ['2027-01-01', midnight, midnight + 3, { keyboard: 0, mouse: 1 }, [midnight]],
  ])
})

test('switching device and server persists the old interval and never sends it to the new server', async t => {
  const { loop, hook, start, wake, advance, register, sent, queue, powerMonitor } = await setup(t)
  const original = require('../dist/main/config-store').getConfig()
  wake()
  loop.startHeartbeatLoop()
  await new Promise(setImmediate)
  hook.emit('mousedown')
  advance(4)
  const second = { deviceId: 'other-device', serverUrl: 'http://127.0.0.1:39867' }
  loop.saveCaptureSettings(second)
  await new Promise(setImmediate)
  assert.equal(queue().status().pending, 0)
  hook.emit('keydown', { keycode: 2 })
  advance(2)
  powerMonitor.emit('lock-screen')
  hook.emit('mousedown')
  advance(40)
  register()
  assert.deepEqual(sent, [])
  powerMonitor.emit('unlock-screen')
  await new Promise(setImmediate)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, second.serverUrl)
  assert.equal(sent[0].row.device_id, second.deviceId)
  assert.deepEqual(sent[0].row.input_events, { keyboard: 1, mouse: 0 })
  register('registering')
  loop.saveCaptureSettings(original)
  await new Promise(setImmediate)
  const row = queue().peek()
  assert.equal(row.device_id, original.deviceId)
  assert.equal(row.interval_start, start)
  assert.equal(row.timestamp, start + 4)
  assert.deepEqual(row.input_events, { keyboard: 0, mouse: 1 })
  register()
  await new Promise(setImmediate)
  assert.equal(sent.length, 2)
  assert.equal(sent[1].url, original.serverUrl)
  assert.deepEqual(sent[1].row, row)
})
