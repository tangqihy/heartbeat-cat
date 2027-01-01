import { app, dialog, nativeImage, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getConfig } from './config-store'

const MAX_IMAGE_BYTES = 16 * 1024 * 1024
export type CatArt = { awake: string; asleep: string }
let cachedArt: Promise<CatArt | null> | undefined
let creating = false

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
  const { catAppearance, pixelScarf, routine } = getConfig()
  cachedArt ??= fs.readFile(assetPath(), 'utf8').then(data => {
    const art: CatArt = JSON.parse(data)
    return /^data:image\/png;base64,/.test(art.awake) && /^data:image\/png;base64,/.test(art.asleep) ? art : null
  }).catch(() => null)
  return { appearance: catAppearance, scarf: pixelScarf, resting: Boolean(routine.rest), custom: await cachedArt }
}

async function chooseImage(window: BrowserWindow, title: string, pngOnly = false) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title,
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: pngOnly ? ['png'] : ['png', 'jpg', 'jpeg', 'webp'] }],
  })
  if (canceled) return null
  const handle = await fs.open(filePaths[0], 'r')
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > MAX_IMAGE_BYTES) throw new Error('请选择 16 MB 以内的图片。')
    const image = nativeImage.createFromBuffer(await handle.readFile())
    if (image.isEmpty()) throw new Error('无法读取这张图片。')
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
  }).catch(() => { throw Error('连接生成服务失败，请检查网络后重试。') })
  if (result.status === 429) throw Error('今天的生成名额已用完，请明天再试。')
  if (result.status === 503) throw Error('生成服务繁忙，请稍后重试。')
  if (!result.ok) throw Error('照片生成暂不可用，请稍后重试。')
  const { awake, asleep } = await result.json() as CatArt
  const decode = (data: string) => asSprite(nativeImage.createFromBuffer(Buffer.from(data, 'base64')))
  return { awake: decode(awake), asleep: decode(asleep) }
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
  if (!hasBackground || !hasSubject) throw new Error('猫咪母版需要有透明背景和可见角色。')
  return sprite.toDataURL()
}

export async function createCustomPet(window: BrowserWindow, onProgress: (status: string) => void) {
  if (creating) return false
  creating = true
  try {
    const service = imageService()
    const buttons = service ? ['选照片并上传', '导入透明 PNG', '取消'] : ['导入透明 PNG', '取消']
    const { response } = await dialog.showMessageBox(window, {
      title: '制作我的猫', message: service ? '用猫咪照片生成像素桌宠' : '照片生成服务暂未开放',
      detail: service
        ? '选中的照片会上传至猫盐服务器（' + service.host + '），由服务器调用 OpenAI 生成睁眼和闭眼两种表情。预览后保存才会替换当前形象。导入透明 PNG 不会上传。'
        : '此版本尚未连接生成服务。仍可直接导入已有的透明像素图。',
      buttons, defaultId: 0, cancelId: buttons.length - 1,
    })
    if (response === buttons.length - 1) return false
    if (service && response === 0) {
      const photo = await chooseImage(window, '选择要上传的猫咪正脸照')
      if (!photo) return false
      onProgress('服务器正在生成两种表情…')
      return await generateOnline(service, photo)
    }
    const awake = await chooseImage(window, '选择正面透明母版', true)
    if (!awake) return false
    const asleep = await chooseImage(window, '选择闭眼透明母版，取消则沿用正面母版', true) ?? awake
    return { awake: asSprite(awake), asleep: asSprite(asleep) }
  } finally {
    creating = false
  }
}

export async function saveCustomPet(art: CatArt) {
  await writePrivateFile(assetPath(), JSON.stringify(art))
  cachedArt = Promise.resolve(art)
}
