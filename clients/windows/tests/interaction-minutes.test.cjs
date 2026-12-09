const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { test } = require('node:test')

test('reports keyboard, pointer and wheel events as unique minutes and discards events during a privacy pause', async t => {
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
})
