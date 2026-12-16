import Fastify        from 'fastify'
import { timingSafeEqual } from 'node:crypto'
import fastifyWs      from '@fastify/websocket'
import staticPlugin   from '@fastify/static'
import path           from 'path'
import { existsSync } from 'fs'
import { heartbeatRoutes } from './routes/heartbeat'
import { deviceRoutes }    from './routes/devices'
import { usageRoutes }     from './routes/usage'
import { bongoRoutes }     from './routes/bongo'
import { rpgRoutes }       from './routes/rpg'
import { resourceRoutes }  from './routes/resources'
import { dataManagementRoutes } from './routes/data-management'
import { addUser, removeUser, handleMessage } from './ws/hub'
import { stmts } from './db/index'

interface AppOptions {
  apiKey?: string
  logger?: boolean
  serveWeb?: boolean
}

export async function buildApp({ apiKey, logger = false, serveWeb = true }: AppOptions = {}) {
  const app = Fastify({ logger, ajv: { customOptions: { coerceTypes: false } } })
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    if (String(reply.getHeader('content-type')).startsWith('text/html')) {
      const ancestors = req.routeOptions.url === '/hello/stage/index.html' ? "'self'" : "'none'"
      reply.header('Content-Security-Policy',
        `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors ${ancestors}`)
    }
  })
  const authorization = apiKey ? Buffer.from(`Bearer ${apiKey}`) : undefined
  await app.register(fastifyWs, { options: { maxPayload: 8192 } })
  await app.register(async (privateApp) => {
    privateApp.addHook('onRequest', async (req, reply) => {
      reply.header('Cache-Control', 'no-store')
      if (!authorization) return
      const provided = Buffer.from(req.headers.authorization ?? '')
      if (provided.length !== authorization.length || !timingSafeEqual(provided, authorization)) {
        return reply.code(401).header('WWW-Authenticate', 'Bearer').send({ error: 'Unauthorized' })
      }
    })

    // API routes must be registered before static-file catch-all
    await privateApp.register(heartbeatRoutes)
    await privateApp.register(deviceRoutes)
    await privateApp.register(usageRoutes)
    await privateApp.register(bongoRoutes)
    await privateApp.register(rpgRoutes)
    await privateApp.register(resourceRoutes)
    await privateApp.register(dataManagementRoutes)

    // WebSocket endpoint for real-time Bongo Cat multiplayer
    privateApp.get('/ws', { websocket: true }, (socket, req) => {
      const { user_id: userId } = req.query as { user_id?: string }
      if (typeof userId !== 'string' || !userId) {
        socket.close(4001, 'user_id required')
        return
      }

      const user = stmts.getUserById.get({ id: userId }) as { display_name: string } | undefined
      if (!user) {
        socket.close(4002, 'user not found')
        return
      }

      addUser(userId, user.display_name, socket)
      app.log.info(`[ws] ${user.display_name} connected`)

      socket.on('message', (raw: Buffer) => {
        try {
          const msg = JSON.parse(String(raw))
          handleMessage(userId, msg)
        } catch {
          // ignore malformed messages
        }
      })

      socket.on('close', () => {
        removeUser(userId, socket)
        app.log.info(`[ws] ${user.display_name} disconnected`)
      })
    })

  })

  app.get('/health', async () => ({ ok: true, ts: Date.now(), heartbeat_receipts: true }))

  // Serve the built web frontend when web/dist exists.
  // Build it first:  cd ../web && npm run build
  const webDist = path.resolve(__dirname, '../../web/dist')
  if (serveWeb && existsSync(path.join(webDist, 'index.html'))) {
    await app.register(staticPlugin, { root: webDist, wildcard: false })
    app.get('/hello', (_req, reply) => reply.redirect('/hello/'))
    // SPA fallback: non-API routes → index.html
    app.setNotFoundHandler(async (req, reply) => {
      if (req.url === '/api' || req.url.startsWith('/api/') || req.url.startsWith('/assets/')) {
        return reply.code(404).send({ error: 'Not found' })
      }
      return reply.sendFile('index.html', webDist)
    })
    app.log.info(`Serving web frontend from ${webDist}`)
  }

  return app
}
