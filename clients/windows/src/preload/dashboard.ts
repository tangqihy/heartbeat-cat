import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
