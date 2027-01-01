// SQLite and the shared route handlers run entirely in this worker.
const { parentPort, workerData } = require('node:worker_threads')
const Fastify = require('fastify')
const { registerCore, health } = require('../shared/src/core')
const { events } = require('../shared/src/events')
const db = require('../shared/src/db').default

async function start() {
  const app = Fastify({ ajv: { customOptions: { coerceTypes: false } } })
  app.get('/health', async () => health())
  await registerCore(app, { multiplayer: false })
  await app.ready()
  let checkpoint = workerData.steam && require('./steam-progress.cjs').createProgress(
    workerData.steam, message => parentPort.postMessage(message),
  )

  events.on('user', (userId, message) => parentPort.postMessage({ type: 'event', userId, message }))
  events.on('restore', () => parentPort.postMessage({ type: 'restore' }))
  parentPort.on('message', async request => {
    if (request === 'close') {
      await app.close()
      db.close()
      parentPort.close()
      return
    }
    const { id, method, url, headers, body } = request
    const response = await app.inject({ method, url, headers, payload: body })
    if (checkpoint && response.statusCode === 200) {
      try { checkpoint(url, method, response) }
      catch {
        checkpoint = undefined
        parentPort.postMessage({ type: 'steam-save-error' })
      }
    }
    parentPort.postMessage({
      type: 'response', id, status: response.statusCode,
      headers: response.headers, body: response.body,
    })
  })
  parentPort.postMessage({ type: 'ready' })
}

start().catch(error => { throw error })
