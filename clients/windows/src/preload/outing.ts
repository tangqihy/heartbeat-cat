import {contextBridge, ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('trip', {
  start: (cb: (data: unknown) => void) => { ipcRenderer.once('outing:start', (_,data) => cb(data)) },
  phase: (name: string) => ipcRenderer.send('outing:phase',name),
})
