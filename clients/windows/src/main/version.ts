import { t } from './language'
import { app } from 'electron'
import { steamStatus } from './steam'

export function versionLabel(): string {
  const channel = !app.isPackaged ? '[[tray.dev]]' : steamStatus() ? '[[tray.steam]]' : '[[tray.standalone]]'
  const { build } = require('../build-info.json')
  return `${t(channel)} v${app.getVersion()} · ${build}`
}
