const assert = require('node:assert/strict')
const { test } = require('node:test')
const { finishFocus, settleFocus, summarizeFocus, isFocusMinutes } = require('../dist/main/focus-session')

const start = Date.parse('2026-12-09T23:58:00Z')
const run = { startedAt: start, endsAt: start + 15 * 60_000, source: 'test', deviceName: 'Desktop' }

test('keeps the deadline across a sleep or relaunch and caps elapsed time at the target', () => {
  const history = { active: run }
  assert.equal(settleFocus(history, start + 1000), history)
  const restored = JSON.parse(JSON.stringify(history))
  const finished = settleFocus(restored, run.endsAt + 3600_000)
  assert.deepEqual(finished, { latest: { ...run, finishedAt: run.endsAt } })
  assert.equal(settleFocus(finished, run.endsAt + 3600_000), finished)
})

test('finishes early without changing the original start or planned end', () => {
  assert.deepEqual(finishFocus({ active: run }, start + 6000),
    { latest: { ...run, finishedAt: start + 6000 } })
  assert.equal(isFocusMinutes(25), true)
  assert.equal(isFocusMinutes(20), false)
  assert.equal(isFocusMinutes('25'), false)
})

test('clips the review across midnight and excludes lock screen, time gaps and other devices', () => {
  const from = start / 1000
  const finished = { ...run, finishedAt: start + 240_000 }
  const session = (app_name, begin, end, device_id = 'desktop') => ({
    app_name, device_id, start_time: from + begin, end_time: from + end,
  })
  assert.deepEqual(summarizeFocus(finished, [
    session('Editor', -20, 60),
    session('Screen Locked', 60, 105),
    session('Editor', 105, 120),
    session('Browser', 125, 255),
    session('Other device', 0, 240, 'other'),
  ], 'desktop'), { seconds: 190, apps: [['Browser', 115], ['Editor', 75]] })
})
