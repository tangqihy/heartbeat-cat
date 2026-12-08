import 'dotenv/config'

async function start(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000)
  const host = process.env.HOST ?? '127.0.0.1'
  const apiKey = process.env.API_KEY?.trim()
  const loopback = ['127.0.0.1', '::1', 'localhost'].includes(host)

  const needsKey = !loopback || process.env.NODE_ENV === 'production'
  const invalidKey = apiKey && (apiKey.length < 24 || apiKey === 'change-me-to-a-random-secret')
  if (invalidKey || (needsKey && !apiKey)) {
    throw new Error('Set API_KEY to a random secret of at least 24 characters (openssl rand -hex 32).')
  }

  const { buildApp } = await import('./app')
  const app = await buildApp({ apiKey, logger: true })
  await app.listen({ port, host })
}

start().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
