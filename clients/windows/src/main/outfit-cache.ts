import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import type { EquippedItem } from './bongo-api'

type Layer = Pick<EquippedItem, 'slot' | 'item_id'>
const slots = new Set(['hat', 'glasses', 'scarf', 'accessory', 'color', 'keyboard'])
const ownerKey = (owner: string) => createHash('sha256').update(owner).digest('hex')

function layers(items: unknown): Layer[] | undefined {
  if (!Array.isArray(items) || items.length > slots.size) return
  const used = new Set<string>()
  const result: Layer[] = []
  for (const item of items) {
    if (!item || !slots.has(item.slot) || used.has(item.slot) ||
        typeof item.item_id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(item.item_id)) return
    used.add(item.slot)
    result.push({ slot: item.slot, item_id: item.item_id })
  }
  return result
}

// A single display-only snapshot. Never restore inventory, SVG references or drafts.
export class OutfitCache {
  private readonly file: string
  private snapshot?: { owner: string, items: Layer[] }

  constructor(directory: string) {
    this.file = path.join(directory, 'outfit-preview.json')
    try {
      if (fs.statSync(this.file).size > 4096) return
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      const items = layers(saved.items)
      if (items && typeof saved.owner === 'string') this.snapshot = { owner: saved.owner, items }
    } catch { /* First launch or unreadable preview. Fetch the real profile as usual. */ }
  }

  read(owner: string) {
    return this.snapshot?.owner === ownerKey(owner) ? this.snapshot.items : undefined
  }

  save(owner: string, items: Layer[]) {
    const safe = layers(items)
    if (!safe) return
    const next = { owner: ownerKey(owner), items: safe }
    const contents = JSON.stringify(next)
    if (contents === JSON.stringify(this.snapshot)) return
    const temp = this.file + '.tmp'
    try {
      fs.writeFileSync(temp, contents, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(temp, this.file)
      this.snapshot = next
    } catch {
      // A failed preview write must not fail a confirmed wardrobe transaction.
      try { fs.unlinkSync(temp) } catch {}
    }
  }
}
