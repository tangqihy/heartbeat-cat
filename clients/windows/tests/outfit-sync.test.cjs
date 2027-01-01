const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { OutfitCache } = require('../dist/main/outfit-cache')
const store = require('../dist/main/config-store')
const api = require('../dist/main/bongo-api')

const crown = { slot: 'hat', item_id: 'hat-crown', svg_ref: 'crown.svg', name: '王冠' }
const scarf = { slot: 'scarf', item_id: 'scarf-rainbow', svg_ref: 'rainbow.svg', name: '彩虹围巾' }

function setup(t) {
  const cfg = { managedLocal: true, deviceId: 'test', userId: 'a', serverUrl: 'http://127.0.0.1:3000' }
  t.mock.method(store, 'getConfig', () => ({ ...cfg }))
  const modulePath = require.resolve('../dist/main/energy-push')
  t.after(() => { delete require.cache[modulePath] })
  const sync = require(modulePath)
  function open(source = sync) {
    const win = new EventEmitter()
    win.isDestroyed = () => false
    win.webContents = new EventEmitter()
    win.history = []
    win.webContents.send = (channel, items) => {
      assert.equal(channel, 'equip-update')
      win.history.push(structuredClone(items))
    }
    source.bindOutfitWindow(win)
    win.webContents.emit('did-finish-load')
    return win
  }
  function restart(dir) {
    delete require.cache[modulePath]
    const fresh = require(modulePath)
    fresh.initializeOutfitPreview(dir)
    return fresh
  }
  return { cfg, sync, open, restart }
}

function temporaryCache(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-outfit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('windows restore offline pixel layers, accept the live profile and remember removal', async t => {
  const { cfg, sync, restart, open } = setup(t)
  const dir = temporaryCache(t)
  cfg.userId = 'private-user'
  cfg.deviceId = 'private-device'
  sync.initializeOutfitPreview(dir)
  sync.publishOutfit([crown, scarf])
  const file = path.join(dir, 'outfit-preview.json')
  const saved = fs.readFileSync(file, 'utf8')
  assert.doesNotMatch(saved, /private|127\.0|svg|name|王冠/)
  const layers = [{ slot: 'hat', item_id: 'hat-crown' }, { slot: 'scarf', item_id: 'scarf-rainbow' }]
  assert.deepEqual(JSON.parse(saved).items, layers)
  cfg.serverUrl = 'http://127.0.0.1:34567'
  cfg.deviceName = 'renamed'
  const fresh = restart(dir)
  const windows = [open(fresh), open(fresh), open(fresh)]
  t.mock.method(api, 'getUserProfile', async () => { throw new Error('offline') })
  await fresh.pushEquipUpdate()
  for (const win of windows) assert.deepEqual(win.history, [layers])
  assert.deepEqual(fresh.currentOutfit(), layers)
  const closed = windows.pop()
  closed.emit('closed')
  api.getUserProfile.mock.mockImplementation(async () => ({ equipped: [crown, scarf] }))
  await fresh.pushEquipUpdate()
  assert.deepEqual(open(fresh).history, [[crown, scarf]])
  fresh.publishOutfit([])
  for (const win of windows) assert.deepEqual(win.history, [layers, [crown, scarf], []])
  assert.deepEqual(closed.history, [layers])
  assert.deepEqual(restart(dir).currentOutfit(), [])
})

test('switching owner clears open windows, blocks stale reads and isolates offline previews', async t => {
  const { cfg, sync, open, restart } = setup(t)
  const dir = temporaryCache(t)
  const win = open()
  cfg.managedLocal = false
  sync.initializeOutfitPreview(dir)
  sync.publishOutfit([scarf])
  let finish
  t.mock.method(api, 'getUserProfile', () => new Promise(resolve => { finish = resolve }))
  const pending = sync.refreshProfile()
  for (const change of [{ userId: 'b' }, { userId: '' }, { deviceId: 'b' }, { managedLocal: true }, { serverUrl: 'http://localhost:4000' }]) {
    const original = { ...cfg }
    Object.assign(cfg, change)
    assert.deepEqual(sync.currentOutfit(), [])
    sync.switchOutfitOwner()
    assert.deepEqual(win.history.at(-1), [])
    assert.deepEqual(restart(dir).currentOutfit(), [])
    Object.assign(cfg, original)
    sync.switchOutfitOwner()
    assert.deepEqual(win.history.at(-1), [{ slot: 'scarf', item_id: 'scarf-rainbow' }])
  }
  finish({ equipped: [crown] })
  assert.equal(await pending, null)
  assert.deepEqual(sync.currentOutfit(), [{ slot: 'scarf', item_id: 'scarf-rainbow' }])
})

test('invalid or unwritable previews do not prevent live wardrobe updates', t => {
  const { sync, open } = setup(t)
  const dir = temporaryCache(t)
  const file = path.join(dir, 'outfit-preview.json')
  new OutfitCache(dir).save('owner', [crown])
  const good = JSON.parse(fs.readFileSync(file, 'utf8'))
  for (const items of [[crown, crown], [{ ...crown, item_id: '../bad' }], [null], [{ ...crown, slot: 'bad' }]]) {
    fs.writeFileSync(file, JSON.stringify({ ...good, items }))
    assert.equal(new OutfitCache(dir).read('owner'), undefined)
  }
  fs.writeFileSync(file, '{')
  sync.initializeOutfitPreview(dir)
  const win = open()
  assert.deepEqual(win.history, [])
  fs.mkdirSync(file + '.tmp')
  sync.publishOutfit([scarf])
  assert.deepEqual(win.history, [[scarf]])
})

test('slow profile reads cannot overwrite newer wardrobe saves or newer successful reads', async t => {
  const { sync, open } = setup(t)
  const pending = []
  t.mock.method(api, 'getUserProfile', () => new Promise(resolve => pending.push(resolve)))
  const win = open()
  const beforeSave = sync.refreshProfile()
  sync.publishOutfit([crown])
  pending[0]({ equipped: [] })
  assert.deepEqual((await beforeSave).equipped, [crown])
  const older = sync.refreshProfile()
  const newer = sync.refreshProfile()
  pending[2]({ equipped: [scarf] })
  await newer
  pending[1]({ equipped: [crown] })
  assert.deepEqual((await older).equipped, [scarf])
  assert.deepEqual(win.history, [[crown], [scarf]])
})
