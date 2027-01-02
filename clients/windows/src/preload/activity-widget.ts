import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('activityWidget', {
  getPet: () => ipcRenderer.invoke('activity-widget:get-pet'),
  onOutfit: (callback: (items: unknown) => void) => {
    ipcRenderer.on('equip-update', (_event, items) => callback(items))
  },
  onPet: (callback: (pet: unknown) => void) => { ipcRenderer.on('activity-widget:pet', (_event, pet) => callback(pet)) },
  onPetInput: (callback: (type: string) => void) => { ipcRenderer.on('activity-widget:pet-input', (_event, type) => callback(type)) },
  setFocusPanel: (panel: false | 'start' | 'running' | 'review' | 'goal' | 'rest') => ipcRenderer.invoke('activity-widget:focus-panel', panel),
  getFocus: () => ipcRenderer.invoke('activity-widget:get-focus'),
  startFocus: (minutes: number) => ipcRenderer.invoke('activity-widget:start-focus', minutes),
  finishFocus: (startedAt: number) => ipcRenderer.invoke('activity-widget:finish-focus', startedAt),
  getFocusReport: (startedAt: number) => ipcRenderer.invoke('activity-widget:focus-report', startedAt),
  setGoal: (minutes: number | null) => ipcRenderer.invoke('activity-widget:set-goal', minutes),
  startRest: () => ipcRenderer.invoke('activity-widget:start-rest'),
  finishRest: () => ipcRenderer.invoke('activity-widget:finish-rest'),
  onRoutine: (callback: (state: unknown) => void) => {
    ipcRenderer.on('activity-widget:routine', (_event, state) => callback(state))
  },
  onOpenGoal: (callback: () => void) => {
    ipcRenderer.on('activity-widget:open-goal', () => callback())
  },
  onFeedback: (callback: (message: unknown) => void) => {
    ipcRenderer.on('activity-widget:feedback', (_event, message) => callback(message))
  },
  getCapture: () => ipcRenderer.invoke('activity-widget:get-capture'),
  openInputSettings: () => ipcRenderer.invoke('activity-widget:input-settings'),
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

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
