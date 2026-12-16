import { app, dialog, nativeImage, safeStorage, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { getConfig } from './config-store'

const MAX_IMAGE_BYTES = 16 * 1024 * 1024
type CatArt = { awake: string; asleep: string }
let cachedArt: Promise<CatArt | null> | undefined
let creating = false

function assetPath() {
  return path.join(app.getPath('userData'), 'custom-pet.json')
}

function keyPath() {
  return path.join(app.getPath('userData'), 'pet-image-key')
}

function environmentKey() {
  return process.env.HEARTBEAT_PET_IMAGE_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()
}

export async function imageKeyStatus() {
  if (environmentKey()) return 'environment'
  return fs.stat(keyPath()).then(info => info.isFile() ? 'stored' : 'missing').catch(() => 'missing')
}

export async function saveImageKey(value: string) {
  if (value.length > 512 || /\s/.test(value)) throw new Error('请输入完整的 API Key。')
  if (!value) {
    await fs.rm(keyPath(), { force: true })
  } else {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('系统凭据存储不可用，请检查钥匙串或通过启动环境配置。')
    await writePrivateFile(keyPath(), safeStorage.encryptString(value))
  }
  return imageKeyStatus()
}

async function getImageKey() {
  const key = environmentKey()
  if (key) return key
  if (await imageKeyStatus() !== 'stored') return undefined
  if (!safeStorage.isEncryptionAvailable()) throw new Error('系统凭据存储不可用。')
  return safeStorage.decryptString(await fs.readFile(keyPath()))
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

const CAT_POSE = 'Transparent PNG asset, square canvas, authentic nearest-neighbor 64-grid pixel art. Use the first image as pose and placement template. Replace the cat identity with the individual cat in the second image, preserving distinctive colors, facial markings, ears and tail. Front-facing head and chest at the same position and scale as the template, with the chin around two thirds down the square. Hidden paws, no keyboard, no accessories, no scene, no lettering. True transparent background. Same overall silhouette bounds as the template.'

async function imageEdit(key: string, images: Buffer[], prompt: string) {
  const form = new FormData()
  form.set('model', process.env.HEARTBEAT_PET_IMAGE_MODEL?.trim() || 'gpt-image-1.5')
  form.set('size', '1024x1024')
  form.set('quality', 'medium')
  form.set('background', 'transparent')
  form.set('output_format', 'png')
  form.set('prompt', prompt)
  images.forEach((buffer, index) => {
    form.append('image[]', new Blob([new Uint8Array(buffer)], { type: 'image/png' }), `reference-${index}.png`)
  })
  const response = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` },
    body: form, redirect: 'error', signal: AbortSignal.timeout(180_000),
  })
  if (!response.ok) throw new Error(`生成服务暂时不可用（HTTP ${response.status}）。`)
  const result = await response.json() as { data?: Array<{ b64_json?: string }> }
  const encoded = result.data?.[0]?.b64_json
  if (!encoded || encoded.length > MAX_IMAGE_BYTES * 2) throw new Error('生成服务未返回可用图片。')
  const image = nativeImage.createFromBuffer(Buffer.from(encoded, 'base64'))
  if (image.isEmpty()) throw new Error('生成的图片无法读取。')
  return image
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
    const available = await imageKeyStatus() !== 'missing'
    let awake: Electron.NativeImage
    let asleep: Electron.NativeImage
    const options = available ? ['选照片并生成', '导入透明 PNG', '取消'] : ['导入透明 PNG', '取消']
    const { response } = await dialog.showMessageBox(window, {
      title: '制作我的猫',
      message: available ? '选择制作方式' : '照片生成服务尚未配置',
      detail: available
        ? '照片会从这台电脑直接发送到 OpenAI Images API。闭眼图使用生成的睁眼图作为参考。Heartbeat Cat 服务器不会收到这些图片，本机应用档案只保存生成后的像素图。'
        : '可以先导入透明像素猫图，或在客户端设置里配置生成密钥。',
      buttons: options, defaultId: 0, cancelId: options.length - 1,
    })
    if (response === options.length - 1) return false

    if (available && response === 0) {
      const key = await getImageKey()
      if (!key) throw new Error('请先在客户端设置里配置生成密钥。')
      const photo = await chooseImage(window, '选择一张猫咪照片')
      if (!photo) return false
      const template = await fs.readFile(path.join(app.getAppPath(), 'src', 'renderer', 'bongo-cat', 'sprites', 'golden.png'))
      onProgress('正在生成像素母版…')
      const { width, height } = photo.getSize()
      const normalized = Math.max(width, height) > 1400
        ? photo.resize(width > height ? { width: 1400 } : { height: 1400 }) : photo
      awake = await imageEdit(key, [template, normalized.toPNG()], CAT_POSE)
      onProgress('正在生成闭眼休息图…')
      asleep = await imageEdit(key, [awake.toPNG()], 'Keep the exact same transparent cat sprite composition, placement, silhouette, colors, and square size. Edit only the eyes into closed sleeping eyelids. No new elements. True transparent background.')
    } else {
      const imported = await chooseImage(window, '选择正面透明母版', true)
      if (!imported) return false
      awake = imported
      asleep = await chooseImage(window, '选择闭眼透明母版，取消则沿用正面母版', true) ?? awake
    }

    const art = { awake: asSprite(awake), asleep: asSprite(asleep) }
    await writePrivateFile(assetPath(), JSON.stringify(art))
    cachedArt = Promise.resolve(art)
    return true
  } finally {
    creating = false
  }
}
