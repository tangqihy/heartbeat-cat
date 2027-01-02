import { language } from './language'
import { BrowserWindow, screen } from 'electron'
import type { OutingGift } from './bongo-api'
import path from 'node:path'
import { getConfig, isBuiltinCat } from './config-store'
import { currentOutfit } from './energy-push'

let cancel: (() => void) | undefined
export function outingBusy() { return !!cancel }
export function stopOuting() { cancel?.() }

// A one-shot, non-activating stage. It has no inventory, network or input bridge.
export function startOuting(cat: BrowserWindow | null, delivery?: {gift:OutingGift; presented:()=>void}) {
  if (!delivery && !getConfig().developerMode) return '[[settings.enableDeveloperModeFirst]]'
  if (cancel) return '[[settings.alreadyOut]]'
  if (!cat || cat.isDestroyed() || !cat.isVisible()) return '[[settings.showCatFirst]]'
  const breed = getConfig().catAppearance
  if (breed !== 'studio' && !isBuiltinCat(breed)) return '[[settings.chooseBuiltInCat]]'
  const source = cat
  const area = screen.getDisplayMatching(cat.getBounds()).workArea
  const win = new BrowserWindow({
    ...area, show: false, frame: false, transparent: true, hasShadow: false,
    resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true,
    fullscreenable: false, movable: false, enableLargerThanScreen: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
      partition: 'pet-outing', backgroundThrottling: false, preload: path.join(__dirname,'../preload/outing.js') },
  })
  win.setIgnoreMouseEvents(true)
  win.setAlwaysOnTop(true, 'floating')
  const channel = cat.webContents.ipc
  const restore = () => {
    if (!cat.isDestroyed() && !cat.webContents.isDestroyed()) cat.webContents.send('outing:away', false)
  }
  const end = () => {
    if (cancel !== end) return
    cancel = undefined
    clearTimeout(timeout)
    channel.removeListener('outing:anchor', begin)
    cat.off('closed', end)
    cat.off('hide', end)
    cat.off('move', end)
    cat.off('resize', end)
    screen.off('display-metrics-changed', end)
    screen.off('display-removed', end)
    restore()
    if (!win.isDestroyed()) win.destroy()
  }
  function begin(event: Electron.IpcMainEvent, data: {x:number;y:number;size:number;scarf:boolean} | null) {
    if (event.senderFrame !== source.webContents.mainFrame || !data ||
      ![data.x,data.y,data.size].every(Number.isFinite) || data.size < 1 || data.size > 512) return end()
    const bounds = source.getContentBounds()
    const stage = win.getContentBounds()
    const zoom = source.webContents.getZoomFactor()
    win.showInactive()
    win.webContents.send('outing:start', {
      x:bounds.x-stage.x+data.x*zoom, y:bounds.y-stage.y+data.y*zoom,
      size:data.size*zoom, breed, faceCode: breed === 'studio' ? getConfig().faceCode : undefined, scarf:!!data.scarf,
      outfit: currentOutfit(),
      gift: delivery?.gift ?? {item_id:'hat-beret',name:'[[item.hat-beret.name]]',category:'hat'},
      preview: !delivery,
    })
  }
  cancel = end
  let returned = false, presented = false
  const timeout = setTimeout(end, 20000)
  cat.once('closed',end)
  cat.once('hide',end)
  cat.once('move',end)
  cat.once('resize',end)
  screen.on('display-metrics-changed',end)
  screen.on('display-removed',end)
  win.once('closed',end)
  win.webContents.once('render-process-gone',end)
  win.webContents.ipc.on('outing:phase', (event, phase) => {
    if (cancel !== end || event.senderFrame !== win.webContents.mainFrame) return
    if (phase === 'leave' && !returned && !cat.isDestroyed()) cat.webContents.send('outing:away',true)
    if (phase === 'return' && !returned) {
      returned = true
      restore()
    }
    if (phase === 'presented' && returned && !presented && !cat.isDestroyed() && cat.isVisible()) {
      presented = true
      delivery?.presented()
    }
    if (phase === 'end') end()
  })
  win.webContents.once('did-finish-load', () => {
    if (cancel !== end || cat.isDestroyed()) return end()
    channel.once('outing:anchor',begin)
    cat.webContents.send('outing:measure')
  })
  void win.loadFile(path.join(__dirname,'../../src/renderer/outing/index.html'), { query: { lang: language() } }).catch(end)
  return '[[wardrobe.outingPreviewNoRewards]]'
}
