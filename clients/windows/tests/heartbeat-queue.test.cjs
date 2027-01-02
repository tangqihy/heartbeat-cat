const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { HeartbeatQueue } = require('../dist/main/heartbeat-queue.js')

const source = JSON.stringify(['http://127.0.0.1:3000', 'test-device'])

function fixture(t, samples) {
  const directory = mkdtempSync(join(tmpdir(), 'heartbeat-queue-test-'))
  t.after(() => rmSync(directory, { force: true, recursive: true }))
  const key = createHash('sha256').update(source).digest('hex')
  const file = join(directory, `${key}.json`)
  writeFileSync(file, JSON.stringify(samples))
  return { directory, file, records: join(directory, key), queue: new HeartbeatQueue(directory, source) }
}

test('migrates old entries without expiring them and recovers pending records after restart', t => {
  const now = Math.floor(Date.now() / 1000)
  const { directory, file, queue } = fixture(t, [{ timestamp: now - 90_000 }, { timestamp: now - 2 }, { timestamp: now }])
  assert.equal(queue.status().pending, 3)
  assert.equal(queue.status().discarded, 0)
  assert.equal(queue.peek().timestamp, now - 90_000)
  queue.complete(queue.peek(), 'rejected')
  queue.complete(queue.peek(), 'accepted')

  const reopened = new HeartbeatQueue(directory, source)
  assert.equal(reopened.status().pending, 1)
  assert.equal(reopened.status().rejected, 1)
  assert.equal(reopened.peek().timestamp, now)
  assert.ok(reopened.status().lastSync > 0)
  assert.equal(existsSync(file), false)
  assert.equal(new HeartbeatQueue(directory, 'other-source').status().lastSync, 0)
})

test('acknowledging an in-flight sample preserves a queue beyond the previous cap', t => {
  const now = Math.floor(Date.now() / 1000)
  const { queue } = fixture(t, Array.from({ length: 1000 }, (_, index) => ({ timestamp: now - 1000 + index })))
  const inFlight = queue.peek()
  queue.enqueue({ timestamp: now })
  assert.equal(queue.status().pending, 1001)
  queue.complete(inFlight, 'accepted')
  assert.equal(queue.peek().timestamp, now - 999)
  assert.equal(queue.status().pending, 1000)
  assert.equal(queue.status().discarded, 0)
})

test('a corrupt sample is preserved without blocking later records across restart', t => {
  const { directory, records, queue } = fixture(t, [1, 2, 3, 4].map(timestamp => ({ timestamp })))
  const broken = join(records, '2')
  writeFileSync(broken + '.json', '{"timestamp":')
  queue.complete(queue.peek(), 'accepted')
  assert.equal(queue.peek().timestamp, 3)
  assert.equal(readFileSync(broken + '.rejected', 'utf8'), '{"timestamp":')
  const reopened = new HeartbeatQueue(directory, source)
  assert.equal(reopened.status().rejected, 1)
  assert.equal(reopened.peek().timestamp, 3)
  assert.equal(reopened.latestTimestamp(), 4)
})
