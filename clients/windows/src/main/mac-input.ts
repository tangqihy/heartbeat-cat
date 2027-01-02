interface MacInput {
  start: (callback: (kind: 1 | 2 | 3) => void) => boolean
  stop: () => void
  active: () => boolean
  foregroundName: () => string | null
  foregroundTitle: () => Promise<string>
  windowBounds: () => Electron.Rectangle[]
}

export function getMacInput(): MacInput {
  return require('../native/heartbeat-input.node')
}
