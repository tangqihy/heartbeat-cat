// Run from the repo root with Node. The same script is the isolated Electron client.
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')

async function client() {
  const { app, dialog } = require('electron')
  await app.whenReady()
  const fetchLocal = global.fetch
  global.fetch = (url, opts) => {
    assert.equal(url.origin, 'http://127.0.0.1:3000')
    return fetchLocal(process.argv.at(-1) + url.pathname, opts)
  }
  dialog.showMessageBox = async () => ({ response: 0 })
  dialog.showOpenDialog = async () => ({ filePaths: [path.resolve('design/photo-pilot/references/0.jpg')] })
  const pet = require('../clients/windows/dist/main/custom-pet')
  const result = await pet.createCustomPet(null, console.log)
  assert.ok(result.awake.startsWith('data:image/png;base64,') && result.awake !== result.asleep)
  await assert.rejects(() => pet.createCustomPet(null, () => {}), /名额已用完/)
  app.exit(0)
}

async function server() {
  const base = path.resolve('server')
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'maoyan-photo-'))
  process.env.HEARTBEAT_PET_IMAGE_API_KEY = 'local-fixture'
  process.env.HEARTBEAT_PET_DESKTOP_DAILY_LIMIT = '1'
  process.env.DATABASE_PATH = ':memory:'
  const bundle = path.join(base, 'node_modules/.cache/maoyan-photo-' + process.pid + '.cjs')
  require(base + '/node_modules/esbuild').buildSync({
    entryPoints: [path.join(base, 'src/app.ts')], bundle: true, platform: 'node', packages: 'external',
    alias: { '@heartbeat/sqlite': 'better-sqlite3' }, define: { __dirname: JSON.stringify(path.join(base, 'dist')) },
    outfile: bundle,
  })
  const { buildApp } = require(bundle)
  fs.unlinkSync(bundle)
  let edits = 0
  // No request is forwarded to a model. Check the real server's two edit requests.
  global.fetch = async (url, opt) => {
    assert.equal(url, 'https://api.openai.com/v1/images/edits')
    assert.equal(opt.body.getAll('image[]').length, edits ? 1 : 2)
    const name = edits++ ? 'luna-rest' : 'luna'
    const sprite = fs.readFileSync('clients/windows/src/renderer/bongo-cat/sprites/' + name + '.png')
    return Response.json({ data: [{ b64_json: sprite.toString('base64') }] })
  }
  const app = await buildApp({ apiKey: require('node:crypto').randomUUID(), serveWeb: false })
  try {
    const url = await app.listen({ host: '127.0.0.1', port: 0 })
    const electron = require('../clients/windows/node_modules/electron')
    const child = spawn(electron, ['--user-data-dir=' + temp, __filename, url], { windowsHide: true, stdio: 'inherit' })
    const [code] = await once(child, 'exit')
    assert.equal(code, 0)
    assert.equal(edits, 2)
    console.log('本地联调通过。两次图像编辑请求、双表情返回和额度限制均符合预期。仅使用固定样例。')
  } finally {
    await app.close()
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
  }
}

;(process.versions.electron ? client() : server()).catch(error => {
  console.error(error)
  process.exit(1)
})
