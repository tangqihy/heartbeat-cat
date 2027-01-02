import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { DeliveryResult, HeartbeatPayload } from './heartbeat'

interface QueueHistory {
  lastSync: number
  discarded: number
  lastResolved?: number
}

function withId(sample: HeartbeatPayload): HeartbeatPayload {
  if (sample.sample_id || !sample.segment_id) return sample
  const identity = JSON.stringify([sample.device_id, sample.timestamp, sample.segment_id])
  return { ...sample, sample_id: createHash('sha256').update(identity).digest('hex').slice(0, 32) }
}

function missing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function readJson(file: string): unknown {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    if (missing(error)) return undefined
    throw error
  }
}

function syncDirectory(directory: string): void {
  if (process.platform === 'win32') return
  const handle = fs.openSync(directory, 'r')
  try { fs.fsyncSync(handle) } catch (error) {
    // Not every filesystem implements fsync for a directory.
    if (!['EINVAL', 'ENOTSUP', 'EBADF'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  } finally { fs.closeSync(handle) }
}

function writeRecord(file: string, data: unknown): void {
  const temporary = file + '.tmp'
  const handle = fs.openSync(temporary, 'w', 0o600)
  try {
    fs.writeFileSync(handle, JSON.stringify(data))
    fs.fsyncSync(handle)
  } finally { fs.closeSync(handle) }
  fs.renameSync(temporary, file)
  syncDirectory(path.dirname(file))
}

function removeFile(file: string): void {
  try { fs.unlinkSync(file) } catch (error) {
    if (!missing(error)) throw error
  }
}

function isSample(value: unknown): value is HeartbeatPayload {
  return typeof value === 'object' && value !== null && 'timestamp' in value &&
    Number.isSafeInteger(value.timestamp) && Number(value.timestamp) > 0
}

export class HeartbeatQueue {
  private readonly directory: string
  private readonly legacyFile: string
  private readonly historyFile: string
  private timestamps: number[] = []
  private offset = 0
  private readonly pending = new Set<number>()
  private readonly unwritten = new Map<number, HeartbeatPayload>()
  private history: QueueHistory = { lastSync: 0, discarded: 0 }
  private unsavedReceipts = 0
  private rejected = 0
  private ready = false
  private queueError = false
  private historyError = false

  constructor(parent: string, source: string) {
    const key = createHash('sha256').update(source).digest('hex')
    this.directory = path.join(parent, key)
    this.legacyFile = path.join(parent, `${key}.json`)
    this.historyFile = path.join(parent, `${key}.status.json`)
    try {
      const saved = readJson(this.historyFile) as QueueHistory | undefined
      if (saved) {
        if (!Number.isSafeInteger(saved.lastSync) || saved.lastSync < 0 ||
            !Number.isSafeInteger(saved.discarded) || saved.discarded < 0 ||
            (saved.lastResolved !== undefined && (!Number.isSafeInteger(saved.lastResolved) || saved.lastResolved < 0))) {
          throw new Error('Invalid queue status')
        }
        this.history = saved
      }
    } catch (error) {
      this.historyError = true
      this.reportError(error)
    }
    this.open()
  }

  private open(): void {
    if (this.ready) return
    try {
      const parent = path.dirname(this.directory)
      fs.mkdirSync(parent, { recursive: true, mode: 0o700 })
      fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 })
      syncDirectory(parent)
      const legacy = readJson(this.legacyFile)
      if (legacy !== undefined) {
        if (!Array.isArray(legacy) || !legacy.every(isSample)) throw new Error('Invalid legacy queue data')
        for (const sample of legacy) {
          const file = this.recordPath(sample.timestamp)
          if (!fs.existsSync(file)) writeRecord(file, withId(sample))
        }
        removeFile(this.legacyFile)
        syncDirectory(parent)
      }

      const entries = fs.readdirSync(this.directory)
      let rejected = 0
      for (const file of entries) {
        const match = /^(\d+)\.(json|rejected)(\.tmp)?$/.exec(file)
        if (!match) continue
        const timestamp = Number(match[1])
        if (match[2] === 'rejected') { rejected++; continue }
        const target = this.recordPath(timestamp)
        if (match[3]) {
          const temporary = target + '.tmp'
          if (!fs.existsSync(target)) {
            let sample: unknown
            try { sample = readJson(temporary) } catch (error) {
              if (!(error instanceof SyntaxError)) throw error
            }
            if (!isSample(sample) || sample.timestamp !== timestamp) {
              fs.renameSync(temporary, path.join(this.directory, `${timestamp}.rejected`))
              syncDirectory(this.directory)
              rejected++
              continue
            }
            fs.renameSync(temporary, target)
            syncDirectory(this.directory)
          } else {
            removeFile(temporary)
          }
        }
        this.pending.add(timestamp)
      }
      this.rejected = rejected
      this.timestamps = [...this.pending].sort((a, b) => a - b)
      this.offset = 0
      this.ready = true
      this.queueError = false
    } catch (error) {
      this.reportError(error)
    }
  }

  private recordPath(timestamp: number): string {
    return path.join(this.directory, `${timestamp}.json`)
  }

  enqueue(sample: HeartbeatPayload): void {
    this.open()
    if (this.pending.has(sample.timestamp)) return
    this.pending.add(sample.timestamp)
    this.timestamps.push(sample.timestamp)
    this.unwritten.set(sample.timestamp, withId(sample))
    this.flushWrites()
  }

  private flushWrites(): void {
    if (!this.ready) return
    for (const [timestamp, sample] of this.unwritten) {
      try {
        writeRecord(this.recordPath(timestamp), sample)
        this.unwritten.delete(timestamp)
      } catch (error) {
        this.reportError(error)
        return
      }
    }
    this.queueError = false
  }

  latestTimestamp(): number {
    return Math.max(this.timestamps.at(-1) ?? 0, this.history.lastResolved ?? 0)
  }

  peek(): HeartbeatPayload | undefined {
    this.open()
    this.flushWrites()
    if (!this.ready) return
    while (this.offset < this.timestamps.length) {
      const timestamp = this.timestamps[this.offset]
      if (this.unwritten.has(timestamp)) return
      try {
        const sample = readJson(this.recordPath(timestamp))
        if (isSample(sample) && sample.timestamp === timestamp) return withId(sample)
      } catch (error) {
        // A temporary I/O failure must never turn a valid sample into a rejection.
        if (!(error instanceof SyntaxError)) {
          this.reportError(error)
          return
        }
      }
      // Keep the original bytes for inspection and let later samples through.
      if (!this.complete({ timestamp }, 'rejected')) return
    }
  }

  complete({ timestamp }: Pick<HeartbeatPayload, 'timestamp'>, result: DeliveryResult): boolean {
    if (this.timestamps[this.offset] !== timestamp) return false
    try {
      const file = this.recordPath(timestamp)
      if (result === 'rejected') {
        fs.renameSync(file, path.join(this.directory, `${timestamp}.rejected`))
      } else {
        removeFile(file)
      }
    } catch (error) {
      this.reportError(error)
      return false
    }
    this.pending.delete(timestamp)
    this.offset++
    if (this.offset >= 1024 && this.offset * 2 >= this.timestamps.length) {
      this.timestamps = this.timestamps.slice(this.offset)
      this.offset = 0
    }
    if (result === 'rejected') this.rejected++
    const firstSync = result === 'accepted' && !this.history.lastSync
    if (result === 'accepted') this.history.lastSync = Date.now()
    this.history.lastResolved = Math.max(this.history.lastResolved ?? 0, timestamp)
    // Samples are durable individually. During replay, newer pending files
    // already preserve the high-water mark across a restart. Batch only stats.
    this.unsavedReceipts++
    if (firstSync || !this.pending.size || this.unsavedReceipts >= 64) this.flushHistory()
    return true
  }

  flushHistory(): void {
    if (!this.unsavedReceipts) return
    try {
      syncDirectory(this.directory)
      writeRecord(this.historyFile, this.history)
      this.unsavedReceipts = 0
      this.historyError = false
    } catch (error) {
      this.historyError = true
      this.reportError(error)
    }
  }

  status() {
    return {
      ...this.history,
      pending: this.pending.size,
      rejected: this.rejected,
      oldestTimestamp: this.timestamps[this.offset] ?? 0,
      storageError: !this.ready || this.queueError || this.historyError || this.unwritten.size > 0,
    }
  }

  private reportError(error: unknown): void {
    if (!this.queueError) console.warn('[heartbeat] local queue storage:', (error as Error).message)
    this.queueError = true
  }
}
