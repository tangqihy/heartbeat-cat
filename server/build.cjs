require('esbuild').buildSync({
  entryPoints: ['src/index.ts'],
  bundle: true, platform: 'node', target: 'node22',
  packages: 'external',
  alias: { '@heartbeat/sqlite': 'better-sqlite3' },
  outfile: 'dist/index.js',
})
