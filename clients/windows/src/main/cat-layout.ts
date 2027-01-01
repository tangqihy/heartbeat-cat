import type { Rectangle } from 'electron'
import type { FloatingSettings } from './config-store'

// All positions are in Electron screen DIPs. The display scale factor has
// already been applied to workArea and must not be multiplied in again.
export function catWindowLayout(
  { catScale, catOnly, position }: FloatingSettings,
  area: Rectangle,
  previous?: Rectangle,
) {
  const baseWidth = catOnly ? 228 : 300
  // Reserve space above the ears for the task badge even when the resource
  // row and typing preview are open. The 192px wardrobe sprite stays intact.
  const baseHeight = catOnly ? 248 : 360
  // Fit the whole stage and HUD on small work areas, without changing the
  // chosen scale in settings. Moving back to a larger display restores it.
  const zoom = Math.min(catScale / 100, area.width / baseWidth, area.height / baseHeight)
  const width = Math.round(baseWidth * zoom)
  const height = Math.round(baseHeight * zoom)
  const right = area.x + area.width - width
  const bottom = area.y + area.height - height
  // Old profiles saved only x/y. Reconstruct their original frame so the
  // extra space for alerts grows upwards instead of pushing the cat down.
  const old = previous ?? position
  const oldWidth = old?.width && Number.isSafeInteger(old.width) && old.width > 0
    ? old.width : Math.round(baseWidth * catScale / 100)
  const oldHeight = old?.height && Number.isSafeInteger(old.height) && old.height > 0
    ? old.height : Math.round((catOnly ? 220 : 300) * catScale / 100)
  const x = old ? old.x + (oldWidth - width) / 2 : right - 20
  const y = old ? old.y + oldHeight - height : bottom - 20
  return {
    zoom,
    bounds: {
      width, height,
      x: Math.max(area.x, Math.min(Math.round(x), right)),
      y: Math.max(area.y, Math.min(Math.round(y), bottom)),
    },
  }
}
