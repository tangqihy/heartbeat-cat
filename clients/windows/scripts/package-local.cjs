const { execFileSync } = require('node:child_process')
if (process.platform === 'win32') {
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'build:local'], { stdio: 'inherit' })
}
