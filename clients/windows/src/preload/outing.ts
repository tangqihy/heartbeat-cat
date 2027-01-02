import {contextBridge, ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('trip', {
  start: (cb: (data: unknown) => void) => { ipcRenderer.once('outing:start', (_,data) => cb(data)) },
  phase: (name: string) => ipcRenderer.send('outing:phase',name),
})

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
