import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { HeartbeatPayload } from './heartbeat'

const LIMIT = 1000
const MAX_AGE_SECONDS = 86400

export class HeartbeatQueue {
  private readonly file: string
  private samples: HeartbeatPayload[] = []

  constructor(directory: string, source: string) {
    const key = createHash('sha256').update(source).digest('hex')
    this.file = path.join(directory, `${key}.json`)
    try {
      if (fs.existsSync(this.file)) this.samples = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (!Array.isArray(this.samples)) this.samples = []
    } catch (error) {
      console.warn('[heartbeat] could not read the local queue:', (error as Error).message)
    }
    this.prune()
  }

  enqueue(sample: HeartbeatPayload): void {
    this.samples.push(sample)
    this.prune()
    this.persist()
  }

  latestTimestamp(): number {
    return this.samples.at(-1)?.timestamp ?? 0
  }

  peek(): HeartbeatPayload | undefined {
    const cutoff = Math.floor(Date.now() / 1000) - MAX_AGE_SECONDS
    if (this.samples[0] && this.samples[0].timestamp < cutoff) {
      this.prune()
      this.persist()
    }
    return this.samples[0]
  }

  remove(): void {
    this.samples.shift()
    this.persist()
  }

  private prune(): void {
    const cutoff = Math.floor(Date.now() / 1000) - MAX_AGE_SECONDS
    this.samples = this.samples.filter(sample => sample && sample.timestamp >= cutoff).slice(-LIMIT)
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 })
      const temporary = this.file + '.tmp'
      fs.writeFileSync(temporary, JSON.stringify(this.samples), { mode: 0o600 })
      fs.renameSync(temporary, this.file)
    } catch (error) {
      console.warn('[heartbeat] could not persist the local queue:', (error as Error).message)
    }
  }
}
