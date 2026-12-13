import type { FastifyInstance } from 'fastify'
import { BACKUP_LIMIT, deleteActivity, exportBackup, restoreBackup, type ActivityDeletion } from '../services/data-management'

const date = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
const timestamp = { type: 'integer', minimum: 1, maximum: 8_640_000_000_000 }

const deletionSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    device_id: { type: 'string', minLength: 1, maxLength: 200, pattern: '\\S' },
    start: timestamp, end: timestamp, first_date: date, last_date: date,
  },
  oneOf: [
    {
      required: ['device_id'],
      not: { anyOf: ['start', 'end', 'first_date', 'last_date'].map(field => ({ required: [field] })) },
    },
    {
      required: ['start', 'end', 'first_date', 'last_date'], not: { required: ['device_id'] },
    },
  ],
}

function utcMidnight(date: string): number {
  const time = Date.parse(`${date}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time / 1000 : NaN
}

export async function dataManagementRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/data/backup', async (_req, reply) => {
    const backup = exportBackup()
    const json = JSON.stringify(backup)
    if (Buffer.byteLength(json) > BACKUP_LIMIT) return reply.code(413).send({ error: 'Backup exceeds 64 MiB' })
    return reply.header('Content-Disposition', `attachment; filename="heartbeat-cat-${backup.created_at.slice(0, 10)}.json"`)
      .type('application/json').send(json)
  })

  app.post('/api/data/restore', { bodyLimit: BACKUP_LIMIT }, async (req, reply) => {
    if (req.headers['x-heartbeat-confirm'] !== 'restore') return reply.code(400).send({ error: 'Restore must be confirmed' })
    try {
      if (restoreBackup(req.body)) {
        for (const client of app.websocketServer.clients) client.close(1012, 'Data restored')
        return { ok: true }
      }
    } catch (err) {
      if (!(err instanceof Error) || !('code' in err) || !String(err.code).startsWith('SQLITE_CONSTRAINT')) throw err
    }
    return reply.code(400).send({ error: 'Invalid or incompatible backup' })
  })

  app.delete<{ Body: ActivityDeletion }>('/api/data/activity', { schema: { body: deletionSchema } }, async (req, reply) => {
    if (req.headers['x-heartbeat-confirm'] !== 'delete') return reply.code(400).send({ error: 'Deletion must be confirmed' })
    const scope = req.body
    const now = Math.floor(Date.now() / 1000)
    if ('start' in scope) {
      const first = utcMidnight(scope.first_date)
      const afterLast = utcMidnight(scope.last_date) + 86_400
      const maxOffset = 14 * 3600
      if (!(first < afterLast && scope.start <= now && scope.start < scope.end
          && Math.abs(first - scope.start) <= maxOffset && Math.abs(afterLast - scope.end) <= maxOffset)) {
        return reply.code(400).send({ error: 'Invalid local date range' })
      }
    }
    const result = deleteActivity.immediate(scope, now)
    return result ?? reply.code(404).send({ error: 'Device not found' })
  })
}
