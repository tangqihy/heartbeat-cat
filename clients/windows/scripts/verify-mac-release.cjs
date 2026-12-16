const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } = require('node:fs')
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
  const addon = join(resources, 'app.asar.unpacked', 'dist', 'native', 'heartbeat-input.node')
  const arch = target === 'x64' ? 'x86_64' : 'arm64'
  exec('/usr/bin/lipo', [executable, '-verify_arch', arch])
  exec('/usr/bin/lipo', [addon, '-verify_arch', arch])

  if (loadModule && process.arch === target) {
    exec(executable, ['-e', [
      'const path = require("node:path");',
      'const fromBundle = require(path.join(process.argv[1], "app.asar", "dist", "main", "mac-input.js"));',
      'const native = fromBundle.getMacInput();',
      'if (!["start", "stop", "active", "foregroundName"].every(name => typeof native[name] === "function")) process.exit(1);',
      'if (native.active()) process.exit(1);',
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
if (process.platform !== 'darwin' || !directory || !targets.length ||
    !targets.every(target => target === 'arm64' || target === 'x64')) {
  console.error('Usage on macOS: node scripts/verify-mac-release.cjs <release-dir> <arm64|x64> [...]')
  process.exit(1)
}

for (const target of targets) verifyRelease(resolve(directory), target)
