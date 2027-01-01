import type { FastifyInstance, FastifyReply } from 'fastify'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import db from '../../shared/src/db/index'

const MAX_IMAGE_BYTES = 16 * 1024 * 1024
const CAT_POSE = [
  'One transparent square PNG. Follow image 1 for framing, placement, crisp 64-grid pixel clusters, dark stepped outlines and limited cel-shaded palette.',
  'Study the individual cat in image 2. Preserve iris colors, left/right asymmetry, nose markings, muzzle shape, coat length and chest pattern.',
  'Adapt the silhouette to this cat. Keep ear tufts, cheek ruffs and a shaggy bib when visible on a long-haired cat. Keep smooth contours on short coats.',
  'Face forward, both eyes open with small catchlights and a soft relaxed gaze, mouth closed. Match the template eye line and scale. Keep ear tips inside the frame.',
  'Head and upper chest only, chest cropped flush at the bottom. No paws, tail, keyboard, accessories, background, lettering, gradients or blur.',
].join(' ')

async function imageEdit(key: string, images: Buffer[], prompt: string) {
  const form = new FormData()
  form.set('model', process.env.HEARTBEAT_PET_IMAGE_MODEL?.trim() || 'gpt-image-2.6-sunburst')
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
  return Buffer.from(encoded, 'base64')
}

export function petImages(app: FastifyInstance, privateApp: FastifyInstance, key: string) {
  const template = readFileSync(path.join(__dirname, '../assets/golden.png'))
  let busy = false
  async function generate(photo: string, reply: FastifyReply, reserve?: () => boolean) {
    reply.header('Cache-Control', 'no-store')
    if (busy) return reply.code(503).send({ error: 'Busy' })
    if (typeof photo !== 'string' || !photo.startsWith('iVBORw0KGgo'))
      return reply.code(400).send({ error: 'Expected a PNG photo' })
    const input = Buffer.from(photo, 'base64')
    if (input.length < 33 || !input.subarray(-8).equals(Buffer.from('49454e44ae426082','hex')))
      return reply.code(400).send({ error: 'Incomplete PNG' })
    if (reserve && !reserve()) return reply.code(429).send({ error: 'Daily limit reached' })
    busy = true
    try {
      const awake = await imageEdit(key, [template, input], CAT_POSE)
      const asleep = await imageEdit(key, [awake], 'Keep the exact same transparent cat sprite composition, placement, silhouette, colors, and square size. Edit only the eyes into relaxed closed eyelids. Remove the catchlights and pupils. Preserve every marking, outline and whisker outside the eyes. No new elements. True transparent background.')
      return { awake: awake.toString('base64'), asleep: asleep.toString('base64') }
    } catch {
      return reply.code(502).send({ error: 'Image generation unavailable' })
    } finally { busy = false }
  }

  // Keep authenticated integrations working, ignoring any legacy template.
  type Upload = { Body: { photo: string } }
  const limit = { bodyLimit: 14 * 1024 * 1024 }
  privateApp.get('/api/pet-images', async () => ({ enabled: true }))
  privateApp.post<Upload>('/api/pet-images', limit, (req, reply) => generate(req.body?.photo, reply))

  // Anonymous desktop access requires a separate, explicit operator budget.
  const budget = Number(process.env.HEARTBEAT_PET_DESKTOP_DAILY_LIMIT)
  if (!Number.isSafeInteger(budget) || budget <= 0) return
  db.exec('CREATE TABLE IF NOT EXISTS pet_generation_usage (day TEXT PRIMARY KEY, attempts INTEGER NOT NULL)')
  const reserve = db.prepare([
    "INSERT INTO pet_generation_usage(day,attempts) VALUES(date('now'),1)",
    'ON CONFLICT(day) DO UPDATE SET attempts=attempts+1 WHERE attempts < ?'
  ].join(' '))
  app.post<Upload>('/api/desktop/pet-images', limit, (req, reply) =>
    generate(req.body?.photo, reply, () => reserve.run(budget).changes === 1))
}
