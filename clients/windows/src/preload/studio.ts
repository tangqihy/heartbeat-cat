import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('petPreview', {
  send: (model: unknown) => ipcRenderer.send('studio:trial', model === null ? null : JSON.stringify(model)),
})

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
