import { BrowserWindow } from 'electron'
import { localDateKey } from './activity-snapshot'
import { getConfig } from './config-store'
import * as bongoApi from './bongo-api'

let bongoCatWindowRef: BrowserWindow | null = null

export function setBongoCatWindowRef(win: BrowserWindow | null): void {
  bongoCatWindowRef = win
}

export async function pushEnergyUpdate(): Promise<void> {
  const cfg = getConfig()
  if (!cfg.userId) return

  try {
    const energy = await bongoApi.getUserEnergy(cfg.userId)
    if (bongoCatWindowRef && !bongoCatWindowRef.isDestroyed()) {
      bongoCatWindowRef.webContents.send('energy-update', energy)
    }
    if (energy.available_boxes > 0 && bongoCatWindowRef && !bongoCatWindowRef.isDestroyed()) {
      bongoCatWindowRef.webContents.send('box-ready')
    }
  } catch {
    // server might be down
  }
}

let outfitRevision = 0
let widgetOutfit: ((items: bongoApi.EquippedItem[]) => void) | undefined

export function onWidgetOutfit(send: (items: bongoApi.EquippedItem[]) => void): void {
  widgetOutfit = send
}

export function publishOutfit(items: bongoApi.EquippedItem[]): void {
  outfitRevision++
  if (bongoCatWindowRef && !bongoCatWindowRef.isDestroyed()) {
    bongoCatWindowRef.webContents.send('equip-update', items)
  }
  widgetOutfit?.(items)
}

export async function pushEquipUpdate(): Promise<void> {
  const cfg = getConfig()
  if (!cfg.userId) return
  const revision = outfitRevision
  try {
    const profile = await bongoApi.getUserProfile(cfg.userId)
    if (revision === outfitRevision) publishOutfit(profile.equipped || [])
  } catch {
    // Keep the last confirmed outfit while offline.
  }
}

export async function fetchAndPushDailyInput(): Promise<void> {
  const cfg = getConfig()
  if (!cfg.userId) return

  try {
    const result = await bongoApi.getDailyInput(cfg.userId, localDateKey())
    if (bongoCatWindowRef && !bongoCatWindowRef.isDestroyed()) {
      bongoCatWindowRef.webContents.send('daily-input-update', {
        keyboard: result.keyboard,
        mouse: result.mouse,
        date: result.date,
      })
    }
  } catch {}
}

export async function pushLevelUpdate(): Promise<void> {
  const cfg = getConfig()
  if (!cfg.userId) return

  try {
    const level = await bongoApi.getUserLevel(cfg.userId)
    if (bongoCatWindowRef && !bongoCatWindowRef.isDestroyed()) {
      bongoCatWindowRef.webContents.send('level-update', level)
    }
  } catch {}
}

