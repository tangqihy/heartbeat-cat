import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('activityWidget', {
  getView: () => ipcRenderer.invoke('activity-widget:get-view'),
  setPin: (pin: boolean) => ipcRenderer.invoke('activity-widget:set-pin', pin),
  hide: () => ipcRenderer.send('activity-widget:hide'),
  openDashboard: () => ipcRenderer.invoke('activity-widget:open-dashboard'),
  onSourceChanged: (callback: () => void) => {
    ipcRenderer.on('activity-widget:source-changed', () => callback())
  },
})
