import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('activityWidget', {
  setFocusPanel: (panel: false | 'start' | 'running' | 'review') => ipcRenderer.invoke('activity-widget:focus-panel', panel),
  getFocus: () => ipcRenderer.invoke('activity-widget:get-focus'),
  startFocus: (minutes: number) => ipcRenderer.invoke('activity-widget:start-focus', minutes),
  finishFocus: (startedAt: number) => ipcRenderer.invoke('activity-widget:finish-focus', startedAt),
  getFocusReport: (startedAt: number) => ipcRenderer.invoke('activity-widget:focus-report', startedAt),
  getCapture: () => ipcRenderer.invoke('activity-widget:get-capture'),
  openPrivacy: () => ipcRenderer.invoke('activity-widget:privacy'),
  setCompact: (compact: boolean) => ipcRenderer.invoke('activity-widget:set-compact', compact),
  onCaptureChanged: (callback: (state: unknown) => void) => {
    ipcRenderer.on('activity-widget:capture-changed', (_event, state) => callback(state))
  },
  getView: () => ipcRenderer.invoke('activity-widget:get-view'),
  setPin: (pin: boolean) => ipcRenderer.invoke('activity-widget:set-pin', pin),
  hide: () => ipcRenderer.send('activity-widget:hide'),
  openDashboard: () => ipcRenderer.invoke('activity-widget:open-dashboard'),
  onSourceChanged: (callback: () => void) => {
    ipcRenderer.on('activity-widget:source-changed', () => callback())
  },
})
