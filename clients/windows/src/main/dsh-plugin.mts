// Standalone Harness host plugin. Only Node built-ins are available here.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'

export const name = 'dsh-heartbeat-cat'
const bridge = join(homedir(), '.heartbeat-cat', 'agents', 'bridge.json')
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 20)
type Session = { id: string; header: { cwd?: string; origin?: string } }
type Event = { type: string; data: any }
type Host = { on(event: 'session/event', listener: (session: Session, event: Event) => void): void }

async function send(signal: object) {
  const { address, token } = JSON.parse(await readFile(bridge, 'utf8'))
  await new Promise<void>(resolve => {
    const socket = createConnection(address, () => socket.end(JSON.stringify({ token, provider: 'deepseek', ...signal })))
    socket.setTimeout(900, () => socket.destroy())
    socket.on('error', () => socket.destroy())
    socket.once('close', () => resolve())
    socket.unref()
  })
}

export function apply(ctx: Host) {
  const active = new WeakMap<Session, { turn: number; approvals: Set<string> }>()
  // Keep quick successive callbacks in order without blocking the agent.
  let delivery = Promise.resolve()
  ctx.on('session/event', (session, { type, data }) => {
    if (session.header.origin === 'subagent') return
    if (type === 'turn/start') active.set(session, { turn: data.turn, approvals: new Set() })
    const current = active.get(session)
    if (!current) return
    let action: string, activity: string | undefined, stepId: string | undefined
    switch (type) {
      case 'turn/start':
        action = 'start'
        activity = '[[agents.analyzingTask]]'
        break
      case 'approval/asked':
        current.approvals.add(data.id)
        action = 'waiting'
        break
      case 'approval/decided':
        if (!current.approvals.delete(data.id) || current.approvals.size) return
        action = 'work'
        activity = '[[agents.continuing]]'
        break
      case 'tool/result':
        if (data.turn !== current.turn) return
        action = data.message.isError ? 'retry' : 'step'
        activity = data.message.isError ? '[[agents.toolFailedContinuing]]' : '[[agents.usingTool]]'
        if (action === 'step') stepId = hash(data.message.toolCallId)
        break
      case 'turn/end':
        if (data.turn !== current.turn) return
        active.delete(session)
        action = data.reason.kind === 'completed' ? 'done' : data.reason.kind === 'aborted' ? 'cancelled' : 'failed'
        break
      default: return
    }
    const signal = {
      session: hash(session.id), turn: hash(String(current.turn)), project: basename(session.header.cwd || '').slice(0, 64),
      action, activity, stepId, pendingApproval: current.approvals.size > 0
    }
    delivery = delivery.then(() => send(signal)).catch(() => {}) // Desktop may be closed.
  })
}
