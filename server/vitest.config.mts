import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      '@heartbeat/sqlite': fileURLToPath(new URL(
        process.env.HEARTBEAT_DESKTOP_TEST === '1' ? '../desktop/sqlite.cjs' : './src/sqlite.ts',
        import.meta.url,
      )),
    },
  },
  test: {
    env: {
      DATABASE_PATH: ':memory:',
    },
    pool: 'forks',
    testTimeout: 10_000,
    fileParallelism: false,
  },
})
