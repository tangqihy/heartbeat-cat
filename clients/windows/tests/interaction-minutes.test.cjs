const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { test } = require('node:test')

test('reports keyboard, pointer and wheel events as unique minutes and discards events during a privacy pause', async t => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
  t.after(() => Object.defineProperty(process, 'platform', platform))
  const hookPath = require.resolve('uiohook-napi')
  const hook = new EventEmitter()
  hook.start = () => {}
  hook.stop = () => {}
  require.cache[hookPath] = { exports: { uIOhook: hook } }
  t.after(() => { delete require.cache[hookPath] })

  const input = require('../dist/main/input')
  await input.startInputHook()
  t.after(() => input.stopInputHook())

  const start = Date.parse('2026-12-09T00:00:00Z')
  let now = start + 59_000
  t.mock.method(Date, 'now', () => now)
  input.setInputEnabled(true)

  hook.emit('keydown', { keycode: 3 })
  hook.emit('keydown', { keycode: 3 })
  hook.emit('mousedown')
  now = start + 60_000
  hook.emit('keydown', { keycode: 3 })
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [start / 1000, start / 1000 + 60])
  hook.emit('mousemove', { x: 80, y: 20 })
  hook.emit('wheel', { rotation: 1 })
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [start / 1000, start / 1000 + 60])
  assert.deepEqual(input.getInputCounts(), { keyboard: 1, mouse: 1 })

  input.setInputEnabled(false)
  hook.emit('mousemove', { x: 90, y: 30 })
  hook.emit('keydown', { keycode: 3 })
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [])
  input.setInputEnabled(true)

  now += 60_000
  hook.emit('wheel', { rotation: 1 })
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [start / 1000 + 120])
  input.clearInteractionMinutes()
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [])

  const feedback = []
  input.setInputCallback((...event) => feedback.push(event))
  input.setInputEnabled(false, true)
  hook.emit('keydown', { keycode: 3 })
  hook.emit('keydown', { keycode: 3 })
  hook.emit('mousedown')
  hook.emit('wheel')
  assert.deepEqual(feedback, [['keyboard', false], ['mouse', false]])
  assert.deepEqual(input.getInputCounts(), { keyboard: 0, mouse: 0 })
  assert.deepEqual(input.getInteractionMinutes(now / 1000), [])

  input.setInputEnabled(false)
  hook.emit('keydown', { keycode: 4 })
  hook.emit('mousedown')
  assert.equal(feedback.length, 2)
})

test('macOS input records only event kinds and honors feedback-only and paused states', async t => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...platform, value: 'darwin' })
  t.after(() => Object.defineProperty(process, 'platform', platform))

  const inputPath = require.resolve('../dist/main/input')
  const nativePath = require.resolve('../dist/main/mac-input')
  let callback
  let ready = false
  const nativeHook = {
    start(handler) { callback = handler; ready = true; return true },
    active() { return ready },
    stop() { ready = false },
  }
  const originalMac = require.cache[nativePath]
  const originalInput = require.cache[inputPath]
  delete require.cache[inputPath]
  require.cache[nativePath] = { exports: { getMacInput: () => nativeHook } }
  t.after(() => {
    if (originalInput) require.cache[inputPath] = originalInput
    else delete require.cache[inputPath]
    if (originalMac) require.cache[nativePath] = originalMac
    else delete require.cache[nativePath]
  })

  const input = require(inputPath)
  await input.startInputHook()
  assert.equal(input.isInputHookReady(), true)
  const feedback = []
  input.setInputCallback((...event) => feedback.push(event))
  input.setInputEnabled(false, false, () => input.setInputEnabled(true))
  callback(1)
  callback(2)
  callback(3)
  assert.deepEqual(input.getInputCounts(), { keyboard: 1, mouse: 1 })
  assert.equal(input.getInteractionMinutes(Date.now() / 1000).length, 1)
  input.setInputEnabled(false, true)
  callback(1)
  callback(2)
  assert.deepEqual(feedback, [['keyboard', true], ['mouse', true], ['keyboard', false], ['mouse', false]])
  assert.deepEqual(input.getInputCounts(), { keyboard: 0, mouse: 0 })
  input.setInputEnabled(false)
  callback(2)
  assert.equal(feedback.length, 4)
  input.stopInputHook()
  assert.equal(input.getInteractionMinutes(Date.now() / 1000), undefined)
})
