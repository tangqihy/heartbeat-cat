import {contextBridge, ipcRenderer as ipc} from 'electron'

contextBridge.exposeInMainWorld('replay', {
  info: () => ipc.invoke('replay-info'),
  configure: (value: unknown) => ipc.invoke('replay-settings',value),
  day: (day:string) => ipc.invoke('replay-day',day),
  image: (day:string,id:string) => ipc.invoke('replay-image',day,id),
  remove: (day:string) => ipc.invoke('replay-delete',day),
  start: (day:string,fps:number) => ipc.invoke('video-start',day,fps),
  chunk: (...args: unknown[]) => ipc.invoke('video-chunk',...args),
  finish: (save:boolean) => ipc.invoke('video-finish',save),
  reveal: () => ipc.send('video-show'),
  changed: (cb: (state:unknown,updated:boolean)=>void) =>
    ipc.on('replay-update',(_,state,updated)=>cb(state,updated)),
})

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipc.on('cat-language', (_, lang) => apply(lang))
})
