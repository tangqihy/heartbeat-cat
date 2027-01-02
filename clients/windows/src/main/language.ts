import { app } from 'electron'
import { getConfig } from './config-store'

const { resolve, translate } = require('../../src/renderer/i18n/language.js')

export function language(): string {
  const chosen = getConfig().language
  return resolve(chosen && chosen !== 'system' ? chosen : app.getLocale())
}
export function t(id: string, args?: Record<string, unknown>): string {
  return translate(id, language(), args)
}
