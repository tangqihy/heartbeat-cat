const fs = require('node:fs')
const path = require('node:path')

const utc = new Date().toISOString().replace(/\D/g, '')
const build = utc.slice(0, 8) + '.' + utc.slice(8, 14)
// Public service origin only. Provider credentials stay on the server.
const origin = process.env.HEARTBEAT_PET_SERVICE_ORIGIN?.trim()
if (origin) {
  const url = new URL(origin)
  if (url.protocol !== 'https:' || url.origin !== origin.replace(/\/$/, ''))
    throw Error('HEARTBEAT_PET_SERVICE_ORIGIN must be an HTTPS origin without credentials or paths')
}
fs.writeFileSync(path.join(__dirname, '../dist/build-info.json'), JSON.stringify({ build, petOrigin: origin || undefined }))
