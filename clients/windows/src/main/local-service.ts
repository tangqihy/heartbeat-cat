import { onSteamProgress, steamSaveError, steamWorkerData } from './steam'
import { app } from 'electron'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { getConfig } from './config-store'
import { useDesktopTransport } from './transport'

let worker: Worker | undefined
let sequence = 0
const pending = new Map<number, (result: Response | Error) => void>()

export function localRequest(url: string, init: RequestInit = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const { method = 'GET', signal, body } = init
    if (!worker) return reject(new Error('[[settings.storageNotReady]]'))
    signal?.throwIfAborted()
    const headers: Record<string, string> = {}
    const input = new Headers(init.headers)
    for (const key of ['content-type', 'x-heartbeat-confirm']) {
      const value = input.get(key)
      if (value) headers[key] = value
    }
    const id = ++sequence
    worker.postMessage({ id, url, method, headers, body })
    const abort = () => finish(signal!.reason)
    function finish(result: Response | Error) {
      pending.delete(id)
      signal?.removeEventListener('abort', abort)
      if (result instanceof Response) resolve(result)
      else reject(result)
    }
    pending.set(id, finish)
    signal?.addEventListener('abort', abort)
  })
}

export async function startLocalService(onChange: () => void, onEvent: (message: Record<string, unknown>) => void) {
  if (!getConfig().managedLocal) return
  useDesktopTransport(localRequest)
  const root = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'build')
  const file = path.join(root, 'local/desktop/runtime/worker.cjs')
  const database = path.join(app.getPath('userData'), 'heartbeat.db')
  let retry: ReturnType<typeof setTimeout> | undefined
  let quitting = false
  let initial = true

  function launch(): Promise<void> {
    return new Promise(resolve => {
      const current = new Worker(file, { workerData: { database, steam: steamWorkerData() } })
      const timeout = setTimeout(() => { void current.terminate() }, 8000)
      current.once('error', error => console.warn('[local] worker failed:', error.message))
      current.once('exit', () => {
        clearTimeout(timeout)
        worker = undefined
        for (const finish of pending.values()) finish(new Error('[[settings.storageDisconnected]]'))
        if (!quitting) {
          if (!initial) onChange()
          retry = setTimeout(launch, 10_000)
        }
        resolve()
      })
      current.on('message', message => {
        if (quitting) return
        switch (message.type) {
          case 'ready':
            clearTimeout(timeout)
            worker = current
            if (!initial) onChange()
            resolve()
            break
          case 'steam-progress':
            onSteamProgress(message.progress, message.milestones)
            break
          case 'steam-save-error':
            steamSaveError()
            break
          case 'event':
            if (message.userId === getConfig().userId) onEvent(message.message)
            break
          case 'restore':
            onChange()
            break
          case 'response':
            pending.get(message.id)?.(new Response(message.body, message))
        }
      })
    })
  }

  app.once('before-quit', () => {
    quitting = true
    clearTimeout(retry)
    worker?.postMessage('close')
  })
  await launch()
  initial = false
}
