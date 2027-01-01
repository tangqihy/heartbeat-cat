import { app } from 'electron'
import { steamStatus } from './steam'

export function versionLabel(): string {
  const channel = !app.isPackaged ? '开发版' : steamStatus() ? 'Steam 版' : '独立版'
  const { build } = require('../build-info.json')
  return `${channel} v${app.getVersion()} · ${build}`
}
