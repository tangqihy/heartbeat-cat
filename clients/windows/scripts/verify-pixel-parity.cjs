// Compare the actual window renderers without starting the app, input hooks or service.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

if (!process.versions.electron) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heartbeat-pixel-'))
  try {
    const env = { ...process.env, HOME: dir, USERPROFILE: dir }
    delete env.ELECTRON_RUN_AS_NODE
    const { error, status } = require('node:child_process').spawnSync(require('electron'), [
      '--user-data-dir=' + dir, '--force-device-scale-factor=1', __filename, root,
    ], {
      stdio: 'inherit', windowsHide: true, timeout: 45000,
      env,
    })
    if (error) throw error
    process.exitCode = status ?? 1
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
} else {
  const { app, BrowserWindow, ipcMain } = require('electron')
  app.disableHardwareAcceleration()
  app.on('window-all-closed', () => {})
  const guard = setTimeout(() => fail(new Error('像素对比超时')), 35000)
  function fail(error) {
    console.error(error)
    app.exit(1)
  }
  const root = process.argv.at(-1)
  const channels = [
    'get-config', 'developer-mode', 'activity-widget:get-view', 'activity-widget:get-focus',
    'activity-widget:get-capture', ...[
      'inventory', 'profile', 'catalog', 'roadmap', 'unlock-config', 'level', 'resources',
      'achievement-catalog', 'achievements', 'achievement-progress', 'skill-tree', 'skills',
      'active-quests', 'quest-shop', 'intensity', 'catalyst-config',
    ].map(name => 'bongo-get-' + name),
  ]
  const layers = [
    { slot: 'hat', item_id: 'hat-crown' },
    { slot: 'scarf', item_id: 'scarf-rainbow' },
    { slot: 'keyboard', item_id: 'kb-piano' },
  ]
  const size = 192
  async function openWindow(name, sync) {
    const preload = name === 'activity-widget' ? 'activity-widget.js' : 'preload.js'
    const win = new BrowserWindow({
      show: false, transparent: name === 'bongo-cat', frame: name !== 'bongo-cat',
      width: name === 'bongo-cat' ? 300 : 700, height: name === 'bongo-cat' ? 360 : 600,
      webPreferences: {
        offscreen: true, contextIsolation: true, sandbox: true, backgroundThrottling: false,
        partition: 'pixel-test', preload: path.join(root, 'dist/preload', preload),
      },
    })
    sync.bindOutfitWindow(win)
    win.webContents.on('preload-error', (_, file, error) => fail(error))
    await win.loadFile(path.join(root, 'src/renderer', name, 'index.html'))
    // Normalize size and background only. All layers and artwork come from the window.
    await win.webContents.insertCSS(`
      #catWrapper, #catWrapper * { animation:none !important; transition:none !important; }
      #catWrapper { position:fixed !important; left:0 !important; top:0 !important;
        z-index:9999 !important; background:#ffefd5 !important; border-radius:0 !important; }
      #catWrapper, #catWrapper #pixelCat { width:192px !important; height:192px !important; }
    `)
    return win
  }
  async function snapshot(win, appearance, dressed) {
    const wc = win.webContents
    const result = await wc.executeJavaScript(`(async () => {
      const mount = document.getElementById('catWrapper')
      const cat = document.getElementById('pixelCat')
      const body = cat.querySelector('image.${appearance}-body.pixel-awake')
      await body.decode()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const rect = cat.getBoundingClientRect()
      return [mount.dataset.appearance, !!mount.dataset.trial, body.getAttribute('href'),
        rect.x, rect.y, rect.width, rect.height, cat.dataset.collar || '',
        !!cat.querySelector('#pixelHat').childElementCount,
        !!cat.querySelector('#pixelKeyboardDetail').childElementCount]
    })()`)
    assert.deepEqual(result, [appearance, false, '../bongo-cat/sprites/' + appearance + '.png',
      0, 0, size, size, dressed ? 'scarf-rainbow' : '', dressed, dressed], wc.getURL())
    const shot = await wc.capturePage({ x: 0, y: 0, width: size, height: size }, { stayHidden: true })
    assert.equal(win.isVisible(), false)
    assert.deepEqual(shot.getSize(), { width: size, height: size })
    return shot.toBitmap()
  }

  app.whenReady().then(async () => {
    const store = require(path.join(root, 'dist/main/config-store.js'))
    store.getConfig = () => ({ managedLocal: true, deviceId: 'test', userId: 'qa' })
    const sync = require(path.join(root, 'dist/main/energy-push.js'))
    let appearance
    for (const key of ['cat-art', 'activity-widget:get-pet', 'wardrobe-pet']) {
      ipcMain.handle(key, () => ({ appearance, scarf: false, custom: null, resting: false }))
    }
    for (const key of channels) {
      ipcMain.handle(key, () => key === 'get-config' ? { catAppearance: appearance, floating: {} } : null)
    }
    const names = ['wardrobe', 'bongo-cat', 'activity-widget']
    const golden = new Map()
    for (appearance of ['golden', 'bobtail', 'ragdoll', 'british', 'luna', 'maine']) {
      sync.publishOutfit(layers)
      const windows = await Promise.all(names.map(name => openWindow(name, sync)))
      let worn
      for (const dressed of [true, false]) {
        if (!dressed) sync.publishOutfit([])
        const [reference, ...others] = await Promise.all(windows.map(win => snapshot(win, appearance, dressed)))
        if (dressed) worn = reference
        else assert.ok(!reference.equals(worn), '卸下搭配后画面未变化')
        if (appearance === 'golden') golden.set(dressed, reference)
        else assert.ok(!reference.equals(golden.get(dressed)), '切换品种后画面未变化')
        for (const [index, image] of others.entries()) {
          assert.equal(image.length, reference.length)
          let changed = 0
          for (let i = 0; i < image.length; i += 4) {
            if (image.readUInt32LE(i) !== reference.readUInt32LE(i)) changed++
          }
          const label = [appearance, dressed ? '已穿戴' : '已卸下', names[index + 1]].join(' ')
          console.log(label, '与背包相差', changed, '像素')
          assert.equal(changed, 0, label)
        }
      }
      for (const win of windows) win.destroy()
    }
    clearTimeout(guard)
    app.exit(0)
  }).catch(fail)
}
