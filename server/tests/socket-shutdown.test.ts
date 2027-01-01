import { once } from 'node:events'
import { expect, it } from 'vitest'
import { buildApp, createTestUser } from './helpers'

it('server shutdown finishes socket cleanup before returning', async () => {
  const app = await buildApp({ serveWeb: false })
  const url = await app.listen({ host: '127.0.0.1', port: 0 })
  const user = createTestUser()
  const client = new WebSocket(url.replace(/^http/, 'ws') + '/ws?user_id=' + user.id)
  try {
    await once(client, 'message')
    expect(app.websocketServer.clients.size).toBe(1)
    const [socket] = app.websocketServer.clients
    let disconnected = false
    socket.once('close', () => { disconnected = true })
    await app.close()
    expect(disconnected).toBe(true)
    expect(app.websocketServer.clients.size).toBe(0)
  } finally {
    client.close()
    await app.close()
  }
})
