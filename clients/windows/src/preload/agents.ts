import {contextBridge,ipcRenderer} from 'electron'
contextBridge.exposeInMainWorld('agents',{
  notifications:(enabled:boolean)=>ipcRenderer.invoke('agents:notifications',enabled),
  settings:()=>ipcRenderer.invoke('agents:settings'),
  jump:(ref:string)=>ipcRenderer.invoke('agents:open',ref),
  setup:()=>ipcRenderer.invoke("agents:control","all",true),
  demo:()=>ipcRenderer.invoke('agents:demo'),
  state:()=>ipcRenderer.invoke('agents:control'),
  change:(p:string,value:boolean)=>ipcRenderer.invoke('agents:control',p,value),
  listen:(cb:(s:unknown)=>void)=>ipcRenderer.on('agents:state',(_,s)=>cb(s))
})

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
