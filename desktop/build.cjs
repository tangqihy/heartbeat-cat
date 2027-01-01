const path = require('node:path')
const fs = require('node:fs')
const { buildSync } = require('esbuild')
const dest = path.resolve(__dirname, '../clients/windows/build/local')

buildSync({
  entryPoints: [path.join(__dirname, 'worker.cjs')],
  outfile: path.join(dest, 'desktop/runtime/worker.cjs'),
  platform: 'node', target: 'node24', bundle: true,
  alias: { '@heartbeat/sqlite': path.join(__dirname, 'sqlite.cjs') },
  banner: { js: "const desktopDbPath = require('node:worker_threads').workerData.database" },
  define: { 'process.env.DATABASE_PATH': 'desktopDbPath' },
})
fs.cpSync(path.resolve(__dirname, '../shared/data'), path.join(dest, 'shared/data'), { recursive: true })
