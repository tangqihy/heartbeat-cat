const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

test('offline first launch persists a missing device ID and local port changes preserve queue identity', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-config-'))
  const electron = require.resolve('electron')
  const modulePath = require.resolve('../dist/main/config-store')
  const saved = require.cache[electron]
  require.cache[electron] = { exports: { app: { getPath: () => dir, isPackaged: true } } }
  t.after(() => {
    delete require.cache[modulePath]
    if (saved) require.cache[electron] = saved
    else delete require.cache[electron]
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const file = path.join(dir, 'config.json')
  const legacy = { serverUrl: 'http://127.0.0.1:32180', floating: { position: { x: -360, y: 42 }, catScale: 200 } }
  fs.writeFileSync(file, JSON.stringify(legacy))
  const first = require(modulePath).loadConfig()
  delete require.cache[modulePath]
  const { loadConfig, deviceSource } = require(modulePath)
  const next = loadConfig()
  assert.ok(first.deviceId)
  assert.equal(first.deviceId, next.deviceId)
  assert.equal(next.managedLocal, false)
  assert.deepEqual(next.floating.position, legacy.floating.position)
  assert.equal(next.floating.catScale, 200)
  const local = { ...next, managedLocal: true }
  assert.notEqual(deviceSource(next), deviceSource(local))
  assert.equal(deviceSource(local), deviceSource({ ...local, serverUrl: 'http://127.0.0.1:3000' }))
})
