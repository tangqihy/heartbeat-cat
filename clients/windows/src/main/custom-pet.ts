import { t } from './language'
import { app, dialog, nativeImage, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getConfig } from './config-store'

const MAX_IMAGE_BYTES = 16 * 1024 * 1024
export type CatArt = { awake: string; asleep: string; paw?: string; toe?: string }
let cachedArt: Promise<CatArt | null> | undefined
let creating = false

// Sample the bib of the finished sprite. The keyboard covers this part
// of the coat, which gives the animated paws a matching colour.
function matchPaws(art: CatArt): CatArt {
  const image = nativeImage.createFromDataURL(art.awake)
  if (image.isEmpty()) return art
  const pixels = image.resize({ width: 16, height: 16 }).toBitmap()
  const sample = [7, 8].flatMap(x => [11, 12, 13].map(y => (y * 16 + x) * 4))
    .filter(offset => pixels[offset + 3] > 200)
  if (!sample.length) return art
  const rgb = [2, 1, 0].map(channel => {
    const values = sample.map(offset => pixels[offset + channel]).sort((a, b) => a - b)
    return values[Math.floor(values.length / 2)]
  })
  const toe = rgb.map(c => c < 70 ? c + 32 : Math.round(c * .72))
  return { awake: art.awake, asleep: art.asleep, paw: 'rgb(' + rgb.join(',') + ')', toe: 'rgb(' + toe.join(',') + ')' }
}

function assetPath() {
  return path.join(app.getPath('userData'), 'custom-pet.json')
}

async function writePrivateFile(target: string, contents: string | Buffer) {
  const tmp = `${target}.${randomUUID()}.tmp`
  try {
    await fs.writeFile(tmp, contents, { mode: 0o600 })
    await fs.rename(tmp, target)
  } finally {
    await fs.rm(tmp, { force: true })
  }
}

export async function petAppearanceView() {
  const { catAppearance, pixelScarf, routine, faceCode } = getConfig()
  cachedArt ??= fs.readFile(assetPath(), 'utf8').then(data => {
    const art: CatArt = JSON.parse(data)
    return /^data:image\/png;base64,/.test(art.awake) && /^data:image\/png;base64,/.test(art.asleep) ? matchPaws(art) : null
  }).catch(() => null)
  return { appearance: catAppearance, photoService: !!imageService(), faceCode, scarf: pixelScarf, resting: Boolean(routine.rest), custom: await cachedArt }
}

async function chooseImage(window: BrowserWindow, title: string, pngOnly = false) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: t(title),
    properties: ['openFile'],
    filters: [{ name: t('photo.images'), extensions: pngOnly ? ['png'] : ['png', 'jpg', 'jpeg', 'webp'] }],
  })
  if (canceled) return null
  const handle = await fs.open(filePaths[0], 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error('[[photo.chooseImageUp16Mb]]')
    const image = nativeImage.createFromBuffer(await handle.readFile())
    if (image.isEmpty()) throw new Error('[[photo.invalidImage]]')
    return image
  } finally {
    await handle.close()
  }
}

// Photo generation is independent of the local activity store and its settings.
function imageService() {
  const { petOrigin } = require('../build-info.json')
  if (petOrigin) return new URL('/api/desktop/pet-images', petOrigin)
  if (!app.isPackaged) return new URL('http://127.0.0.1:3000/api/desktop/pet-images')
}

async function generateOnline(url: URL, photo: Electron.NativeImage) {
  const { width, height } = photo.getSize()
  const input = Math.max(width, height) > 1400 ? photo.resize(width > height ? { width: 1400 } : { height: 1400 }) : photo
  const result = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(370000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photo: input.toPNG().toString('base64') }),
  }).catch(() => { throw Error('[[photo.connectionFailedCheckNetwork]]') })
  if (result.status === 404) throw Error('[[native.aiIsOfflineChooseFreeStudio]]')
  if (result.status === 429) throw Error('[[photo.dailyLimitReachedTryTomorrow]]')
  if (result.status === 503) throw Error('[[photo.serviceBusyTryLater]]')
  if (!result.ok) throw Error('[[photo.photoGenerationUnavailableTryLater]]')
  const { awake, asleep } = await result.json() as CatArt
  const decode = (data: string) => asSprite(nativeImage.createFromBuffer(Buffer.from(data, 'base64')))
  return matchPaws({ awake: decode(awake), asleep: decode(asleep) })
}

function asSprite(image: Electron.NativeImage) {
  const sprite = image.resize({ width: 256, height: 256, quality: 'best' })
  const pixels = sprite.toBitmap()
  let hasBackground = false
  let hasSubject = false
  for (let alpha = 3; alpha < pixels.length && !(hasBackground && hasSubject); alpha += 4) {
    if (pixels[alpha] < 16) hasBackground = true
    if (pixels[alpha] > 240) hasSubject = true
  }
  if (!hasBackground || !hasSubject) throw new Error('[[photo.useVisibleCatOnTransparentBackground]]')
  return sprite.toDataURL()
}

export async function createCustomPet(window: BrowserWindow, source: 'photo' | 'png', onProgress: (status: string) => void) {
  if (creating) return false
  creating = true
  try {
    if (source === 'photo') {
      const service = imageService()
      if (!service) throw Error('[[native.serviceUnavailableUseFreeStudioOffline]]')
      const { response } = await dialog.showMessageBox(window, {
        title: t('photo.createCatFromPhoto'), message: t('photo.drawCatWithAi'),
        detail: t('photo.uploadConsent', { host: service.host }),
        buttons: [t('photo.chooseUpload'), t('common.cancel')], defaultId: 1, cancelId: 1,
      })
      if (response !== 0) return false
      const photo = await chooseImage(window, '[[photo.selectFrontFacingCatPhotoUpload]]')
      if (!photo) return false
      onProgress('[[photo.drawingOpenClosedEyes]]')
      return await generateOnline(service, photo)
    }
    const awake = await chooseImage(window, '[[photo.chooseTransparentBaseSprite]]', true)
    if (!awake) return false
    const asleep = await chooseImage(window, '[[photo.chooseSleepingSpriteOrCancelReuse]]', true) ?? awake
    return matchPaws({ awake: asSprite(awake), asleep: asSprite(asleep) })
  } finally {
    creating = false
  }
}

export async function saveCustomPet(art: CatArt) {
  await writePrivateFile(assetPath(), JSON.stringify(art))
  cachedArt = Promise.resolve(art)
}
