const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { accessSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

function exec(file, args, options = {}) {
  return execFileSync(file, args, { encoding: 'utf8', ...options })
}

function verifyApp(directory, target, label, { loadModule = false } = {}) {
  const bundles = readdirSync(directory).filter(entry => entry.endsWith('.app'))
  if (bundles.length !== 1) throw new Error(`${label}: expected exactly one application bundle`)
  const contents = join(directory, bundles[0], 'Contents')
  const appName = bundles[0].slice(0, -4)
  const executable = join(contents, 'MacOS', appName)
  const resources = join(contents, 'Resources')
  for (const file of ['desktop/runtime/worker.cjs', 'shared/data/item-catalog.json', 'web/dist/index.html']) {
    accessSync(join(resources, 'local', file))
  }
  const addon = join(resources, 'app.asar.unpacked', 'dist', 'native', 'heartbeat-input.node')
  const arch = target === 'x64' ? 'x86_64' : 'arm64'
  exec('/usr/bin/lipo', [executable, '-verify_arch', arch])
  exec('/usr/bin/lipo', [addon, '-verify_arch', arch])

  if (loadModule && process.arch === target) {
    exec(executable, ['-e', [
      'const path = require("node:path");',
      'const fromBundle = require(path.join(process.argv[1], "app.asar", "dist", "main", "mac-input.js"));',
      'const native = fromBundle.getMacInput();',
      'if (!["start", "stop", "active", "foregroundName", "foregroundTitle", "windowBounds"].every(name => typeof native[name] === "function")) process.exit(1);',
      'if (native.active()) process.exit(1);',
      'const { Worker } = require("node:worker_threads");',
      'const worker = new Worker(path.join(process.argv[1], "local/desktop/runtime/worker.cjs"), {workerData: {database: ":memory:"}});',
      'let healthy = false;',
      'worker.on("message", msg => {',
      '  if (msg.type === "ready") worker.postMessage({id:1, method:"GET", url:"/health", headers:{}});',
      '  if (msg.type === "response") { healthy = msg.status === 200; worker.postMessage("close") }',
      '});',
      'worker.on("exit", code => process.exit(healthy && !code ? 0 : 1));',
    ].join(' '), resources], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 30_000 })
  }

  return createHash('sha256').update(readFileSync(addon)).digest('hex')
}

function verifyRelease(directory, target) {
  const files = readdirSync(directory)
  const artifacts = ['zip', 'dmg'].map(extension => {
    const matches = files.filter(file => file.endsWith(`-mac-${target}.${extension}`))
    if (matches.length !== 1) throw new Error(`Expected one ${extension.toUpperCase()} for ${target}`)
    return join(directory, matches[0])
  })
  const stage = mkdtempSync(join(tmpdir(), 'heartbeat-mac-release-'))
  const extracted = join(stage, 'zip')
  const mounted = join(stage, 'dmg')
  mkdirSync(extracted)
  mkdirSync(mounted)
  try {
    exec('/usr/bin/ditto', ['-x', '-k', artifacts[0], extracted])
    const zipHash = verifyApp(extracted, target, artifacts[0], { loadModule: true })

    exec('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mounted, artifacts[1]])
    try {
      const dmgHash = verifyApp(mounted, target, artifacts[1])
      if (dmgHash !== zipHash) throw new Error(`${target}: native module differs between ZIP and DMG`)
    } finally {
      try {
        exec('/usr/bin/hdiutil', ['detach', mounted])
      } catch {
        // Some hosts briefly keep a read-only image open for indexing.
        exec('/usr/bin/hdiutil', ['detach', '-force', mounted])
      }
    }
    console.log(`${target}: DMG and ZIP contain the matching native input module`)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

const [directory, ...targets] = process.argv.slice(2)
const unpacked = targets.at(-1) === '--dir'
if (unpacked) targets.pop()
if (process.platform !== 'darwin' || !directory || !targets.length ||
    !targets.every(target => target === 'arm64' || target === 'x64')) {
  console.error('Usage on macOS: node scripts/verify-mac-release.cjs <release-dir> <arm64|x64> [...]')
  process.exit(1)
}

for (const target of targets) {
  if (unpacked) verifyApp(resolve(directory), target, directory, { loadModule: true })
  else verifyRelease(resolve(directory), target)
}

// Manual CI also exercises the separate recording build. Never open a window
// or request permissions on the runner. Tag releases only check their artifacts.
if (!unpacked && process.env.GITHUB_EVENT_NAME === 'workflow_dispatch') {
  exec('/bin/bash', [resolve(__dirname, '../../../scripts/mac-recording.sh'), '--verify'], { stdio: 'inherit' })
}
