const assert = require('node:assert/strict')
const { test } = require('node:test')
const { advanceRoutine, EMPTY_ROUTINE, routineView, validGoal } = require('../dist/main/cat-routine')

const start = new Date(2026, 11, 9, 10, 0).getTime()
const minute = 60_000
const launch = { type: 'start-focus', minutes: 15, source: 'local', deviceName: 'Desktop' }
const apply = (state, now, action) => advanceRoutine(state.focus, state.routine, now, action)

test('fires a daily goal during focus and completes the timer only once across restart', () => {
  const state = advanceRoutine({}, { ...EMPTY_ROUTINE, dailyGoalMinutes: 15 }, start, launch)
  const done = apply(state, start + 15 * minute)
  assert.deepEqual(done.feedback, ['focus-finished', 'goal-reached'])
  assert.equal(routineView(done.focus, done.routine, start + 15 * minute).goal.focused, 15)

  const restored = JSON.parse(JSON.stringify(done))
  assert.deepEqual(apply(restored, start + 25 * minute).feedback, [])
  assert.deepEqual(apply(restored, start + 26 * minute, { type: 'set-goal', minutes: 3 }).feedback, [])
  assert.equal(validGoal(0), false)
  assert.equal(validGoal(30), true)
  assert.equal(validGoal(null), true)
})

test('includes active progress without counting it twice on an early finish', () => {
  const state = advanceRoutine({}, { ...EMPTY_ROUTINE, dailyGoalMinutes: 2 }, start, launch)
  const marked = apply(state, start + 2 * minute)
  assert.deepEqual(marked.feedback, ['goal-reached'])
  const stopped = apply(marked, start + 3 * minute, { type: 'finish-focus', startedAt: start })
  assert.deepEqual(stopped.feedback, ['focus-finished'])
  assert.equal(routineView(stopped.focus, stopped.routine, start + 3 * minute).goal.focused, 3)
})

test('splits focused time at local midnight and evaluates a separate goal for each day', () => {
  const midnight = new Date(2026, 11, 10).getTime()
  const state = advanceRoutine({}, { ...EMPTY_ROUTINE, dailyGoalMinutes: 1 }, midnight - 2 * minute, launch)
  const yesterday = apply(state, midnight - minute)
  assert.deepEqual(yesterday.feedback, ['goal-reached'])
  const today = apply(yesterday, midnight + minute, { type: 'finish-focus', startedAt: midnight - 2 * minute })
  assert.deepEqual(today.feedback, ['focus-finished', 'goal-reached'])
  assert.equal(routineView(today.focus, today.routine, midnight).goal.focused, 1)
  assert.deepEqual(Object.values(today.routine.focusByDay), [2 * minute, minute])
})

test('rest has its own timer and feedback, cannot overlap focus, and adds no goal progress', () => {
  const resting = advanceRoutine({}, EMPTY_ROUTINE, start, { type: 'start-rest' })
  assert.deepEqual(resting.feedback, ['rest-started'])
  const attempted = apply(resting, start + minute, launch)
  assert.equal(attempted.focus.active, undefined)
  assert.equal(attempted.routine.rest.endsAt, start + 5 * minute)

  const awake = apply(attempted, start + 5 * minute)
  assert.deepEqual(awake.feedback, ['rest-finished'])
  assert.equal(routineView(awake.focus, awake.routine, start + 5 * minute).goal.focused, 0)
  assert.deepEqual(apply(awake, start + 6 * minute).feedback, [])
  const focused = apply(awake, start + 6 * minute, launch)
  const blockedRest = apply(focused, start + 7 * minute, { type: 'start-rest' })
  assert.equal(blockedRest.routine.rest, undefined)
})
