import { language } from './language'
import { app, BrowserWindow, net, session } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { localRequest } from './local-service'

let dashboard: BrowserWindow | null = null

async function handleDashboard(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.host !== 'dashboard') return new Response(null, { status: 403 })
  if (url.pathname.startsWith('/api/')) {
    const { method, headers, signal } = request
    const body = request.body ? await request.text() : undefined
    return localRequest(url.pathname + url.search, { method, headers, body, signal })
  }
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  if (file !== 'index.html' && !/^(?:assets|app-icons)\/[a-zA-Z0-9_.-]+$/.test(file)) {
    return new Response(null, { status: 404 })
  }
  const root = app.isPackaged
    ? path.join(process.resourcesPath, 'local/web/dist')
    : path.resolve(app.getAppPath(), '../../web/dist')
  const result = await net.fetch(pathToFileURL(path.join(root, file)).href)
  if (file !== 'index.html') return result
  const headers = new Headers(result.headers)
  headers.set('Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
  return new Response(result.body, { headers, status: result.status })
}

export async function openLocalDashboard() {
  if (dashboard) {
    if (dashboard.isMinimized()) dashboard.restore()
    dashboard.focus()
    return
  }
  // Only this sandboxed, in-memory session can access the local API.
  const isolated = session.fromPartition('heartbeat-dashboard')
  if (!isolated.protocol.isProtocolHandled('heartbeat')) {
    isolated.protocol.handle('heartbeat', handleDashboard)
  }
  const win = new BrowserWindow({
    width: 1120, height: 780, show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '../preload/dashboard.js'), session: isolated, sandbox: true, contextIsolation: true },
  })
  dashboard = win
  win.once('ready-to-show', () => win.show())
  win.once('closed', () => { dashboard = null })
  win.webContents.on('will-navigate', event => event.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  try {
    await win.loadURL('heartbeat://dashboard/?lang=' + language())
  } catch (error) {
    win.destroy()
    throw error
  }
}
