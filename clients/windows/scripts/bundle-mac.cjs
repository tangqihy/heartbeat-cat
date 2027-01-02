const { execFileSync } = require('node:child_process')
const { resolve } = require('node:path')

// Direct electron-builder invocations (including release CI) only install the
// client. Both Mac architectures share the same JS runtime and dashboard.
let bundled = false
module.exports = ({ electronPlatformName }) => {
  if (electronPlatformName !== 'darwin' || bundled) return
  const options = { cwd: resolve(__dirname, '../../..'), stdio: 'inherit' }
  for (const dir of ['desktop', 'web']) {
    execFileSync('npm', ['ci', '--prefix', dir], options)
  }
  execFileSync('npm', ['run', 'bundle', '--prefix', 'desktop'], options)
  bundled = true
}
