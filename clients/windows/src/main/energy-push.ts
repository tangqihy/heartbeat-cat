import { BrowserWindow } from 'electron'
import { deviceSource, getConfig } from './config-store'
import * as bongoApi from './bongo-api'
import { OutfitCache } from './outfit-cache'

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

let sequence = 0
let ownerRevision = 0
let confirmed: { owner: string, sequence: number, items: bongoApi.EquippedItem[] } | undefined
let preview: OutfitCache | undefined

export function initializeOutfitPreview(directory: string) {
  preview = new OutfitCache(directory)
}

export function outfitOwner(cfg = getConfig()): string {
  return JSON.stringify([deviceSource(cfg), cfg.userId])
}

function displayItems() {
  const owner = outfitOwner()
  if (confirmed?.owner === owner) return confirmed.items
  return getConfig().userId ? preview?.read(owner) : undefined
}

export function currentOutfit() {
  // The outing renderer only needs local sprite identifiers.
  return (displayItems() ?? []).map(({ slot, item_id }) => ({ slot, item_id }))
}

const outfitWindows = new Set<BrowserWindow>()

export function bindOutfitWindow(win: BrowserWindow): void {
  win.webContents.on('did-finish-load', () => {
    if (win.isDestroyed()) return
    outfitWindows.add(win)
    const items = displayItems()
    if (items) win.webContents.send('equip-update', items)
  })
  win.once('closed', () => outfitWindows.delete(win))
}

function broadcastOutfit(items: ReturnType<typeof currentOutfit>): void {
  for (const win of outfitWindows) {
    if (!win.isDestroyed()) win.webContents.send('equip-update', items)
  }
}

export function switchOutfitOwner(): void {
  ownerRevision++
  confirmed = undefined
  broadcastOutfit(displayItems() ?? [])
}

export function publishOutfit(items: bongoApi.EquippedItem[], order = ++sequence): void {
  const owner = outfitOwner()
  const previous = confirmed?.owner === owner ? confirmed.items : undefined
  confirmed = { owner, sequence: order, items }
  if (getConfig().userId) preview?.save(owner, items)
  if (previous && JSON.stringify(previous) === JSON.stringify(items)) return
  broadcastOutfit(items)
}

export async function refreshProfile() {
  const cfg = getConfig()
  if (!cfg.userId) return null
  const owner = outfitOwner(cfg)
  const revision = ownerRevision
  const order = ++sequence
  const profile = await bongoApi.getUserProfile(cfg.userId)
  if (revision !== ownerRevision || owner !== outfitOwner()) return null
  // A delayed read must never undo a wardrobe save or a newer successful read.
  if (confirmed && confirmed.owner === owner && confirmed.sequence > order) {
    return { ...profile, equipped: confirmed.items }
  }
  if (Array.isArray(profile.equipped)) publishOutfit(profile.equipped, order)
  return profile
}

export async function pushEquipUpdate(): Promise<void> {
  try {
    await refreshProfile()
  } catch {
    // Keep the last confirmed outfit while offline.
  }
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

