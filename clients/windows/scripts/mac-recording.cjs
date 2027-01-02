const { build, Platform } = require('electron-builder')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')

async function main() {
  const output = 'release/recording'
  await build({
    targets: Platform.MAC.createTarget('dir'),
    publish: 'never',
    config: {
      productName: '猫盐',
      appId: 'com.heartbeat.desktop.recording',
      extraMetadata: { productName: '猫盐', recordingProfile: true },
      mac: { identity: '-' },
      directories: { output },
    },
  })
  const dir = join(output, process.arch === 'arm64' ? 'mac-arm64' : 'mac')
  execFileSync(process.execPath, ['scripts/verify-mac-release.cjs', dir, process.arch, '--dir'], { stdio: 'inherit' })
}
main().catch(err => { console.error(err); process.exitCode = 1 })
