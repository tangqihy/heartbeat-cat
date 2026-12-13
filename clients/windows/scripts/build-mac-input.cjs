const { execFileSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const { join } = require('node:path')

if (process.platform === 'darwin') {
  const root = join(__dirname, '..')
  const destination = join(root, 'dist', 'native')
  // Koffi ships the standard Node-API headers used by the prebuilt desktop client.
  const headers = join(root, 'node_modules', 'koffi', 'vendor', 'node-api-headers', 'include')
  mkdirSync(destination, { recursive: true })
  execFileSync('clang', [
    '-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=12.0', '-O2',
    '-bundle', '-undefined', 'dynamic_lookup', '-framework', 'ApplicationServices', '-framework', 'AppKit',
    '-I', headers, join(root, 'src', 'native', 'mac-input.m'),
    '-o', join(destination, 'heartbeat-input.node'),
  ], { stdio: 'inherit' })
}
