import type { FastifyInstance } from 'fastify'
import { heartbeatRoutes } from './routes/heartbeat'
import { deviceRoutes }    from './routes/devices'
import { usageRoutes }     from './routes/usage'
import { bongoRoutes }     from './routes/bongo'
import { rpgRoutes }       from './routes/rpg'
import { resourceRoutes }  from './routes/resources'
import { dataManagementRoutes } from './routes/data-management'

export function health() {
  return { ok: true, ts: Date.now(), heartbeat_receipts: true }
}

export async function registerCore(app: FastifyInstance, options: { multiplayer: boolean }) {
  await app.register(heartbeatRoutes)
  await app.register(deviceRoutes)
  await app.register(usageRoutes)
  await app.register(bongoRoutes, options)
  await app.register(rpgRoutes, options)
  await app.register(resourceRoutes)
  await app.register(dataManagementRoutes)
}
