// Renderer-independent motion sampling. Clock values are monotonic milliseconds.
const PetEngine = (() => {
  const breeds = ['golden', 'bobtail']
  const limits = { left: [15, 25], right: [39, 49], floor: [51, 54], depth: [1, 4], recovery: [90, 260] }
  function preset(breed = 'golden') {
    if (!breeds.includes(breed)) throw Error('未知角色模板')
    const gold = breed === 'golden'
    return { version: 1, breed, left: gold ? 20 : 21, right: gold ? 44 : 43, floor: 52,
      depth: 3, recovery: gold ? 180 : 140, coat: gold ? '#da944c' : '#996948',
      pad: gold ? '#74b4a2' : '#da897a', eyes: gold ? '#939c69' : '#b1a751' }
  }
  function validate(input) {
    if (!input || input.version !== 1 || !breeds.includes(input.breed)) throw Error('需要 Pet Studio v1 角色文件')
    const model = preset(input.breed)
    for (const [key, [min, max]] of Object.entries(limits)) {
      const value = input[key]
      if (!Number.isInteger(value) || value < min || value > max) throw Error(key + ' 超出范围 ' + min + '–' + max)
      model[key] = value
    }
    for (const key of ['coat', 'pad', 'eyes']) {
      if (typeof input[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[key])) throw Error('颜色格式有误')
      model[key] = input[key]
    }
    return model
  }
  function motion() {
    let times = [-Infinity, -Infinity], side = 0, touched = -Infinity, tempo = 0
    return {
      press(now) {
        const gap = now - Math.max(...times)
        tempo = gap > 500 ? 0 : Math.min(1, tempo * .65 + Math.min(1, 160 / gap) * .45)
        times[side] = now
        side = 1 - side
      },
      pet(now) { touched = now },
      sample(now, model, mode = 'idle', reduced = false) {
        const sleeping = mode === 'sleep'
        const affection = mode === 'pet' ? now % 1550 : now - touched
        const happy = affection < 880
        const age = now - Math.max(...times)
        const rhythm = tempo * Math.max(0, 1 - age / 650)
        const feet = times.map(time => {
          const t = (now - time) / model.recovery
          if (sleeping || reduced || t < 0 || t >= 1) return 0
          if (t < .28) return model.depth
          if (t < .52) return Math.ceil(model.depth / 2)
          return t < .82 ? -2 : -1
        })
        const phase = now / (model.breed === 'golden' ? 780 : 570)
        const breathe = Math.round(Math.sin(phase) * .85)
        const rub = happy ? Math.round(2 * Math.sin(affection / 140)) : 0
        const blink = (now + 2500) % (model.breed === 'golden' ? 5100 : 3720) < 145
        return { feet, closed: sleeping || happy || (!reduced && (blink || rhythm > .78)),
          x: reduced || sleeping ? 0 : rub || Math.round(rhythm * Math.sin(now / 135)),
          y: reduced ? 0 : sleeping ? 2 + breathe : happy ? -Math.abs(rub) : breathe,
          heart: happy ? reduced ? 0 : Math.floor(affection / 95) : null,
          active: !reduced && (age < 650 || happy) }
      }
    }
  }
  const rgb = hex => [1,3,5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const shade = (hex, n) => 'rgb(' + rgb(hex).map(v => Math.min(255, Math.max(0, v + n))).join(',') + ')'
  const ink = '#392734'
  function canvas() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    return c
  }
  // Cache the 64px palette pass. Keep outlines, white bibs, whiskers and pupils untouched.
  function texture(image, m) {
    const c = canvas(), ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(image, 0, 0, 64, 64)
    const pixels = ctx.getImageData(0, 0, 64, 64), p = pixels.data
    const base = preset(m.breed)
    const delta = rgb(m.coat).map((v, i) => v - rgb(base.coat)[i])
    for (let i = 0; i < p.length; i += 4) {
      const x = i / 4 % 64, y = Math.floor(i / 256)
      p[i+3] = p[i+3] < 128 ? 0 : 255
      if (!p[i+3]) continue
      const [r,g,b] = [p[i],p[i+1],p[i+2]]
      if (y >= 24 && y <= 29 && ((x >= 19 && x <= 28) || (x >= 34 && x <= 43)) && g > b + 10 && g > 64 && r < g + 25) {
        if (base.eyes !== m.eyes) p.set(rgb(m.eyes), i)
      } else if (r > 82 && r - b > 40 && g < 198 && g > b) {
        for (let k=0;k<3;k++) p[i+k] += delta[k] * Math.min(1,(r-82)/70)
      }
    }
    ctx.putImageData(pixels, 0, 0)
    return c
  }
  async function load() {
    const assets = {}
    await Promise.all(breeds.map(async breed => {
      assets[breed] = await Promise.all(['','-rest'].map(async suffix => {
        const image = new Image()
        image.src = '../bongo-cat/sprites/' + breed + suffix + '.png'
        await image.decode()
        return image
      }))
    }))
    let cache, skin
    return (ctx, model, pose) => {
      const key = [model.breed,model.coat,model.eyes].join()
      if (key !== cache) { skin = assets[model.breed].map(image => texture(image, model)); cache = key }
      paint(ctx, model, pose, skin)
    }
  }
  function paint(ctx, m, pose, skin) {
    const rect = (x,y,w,h,color) => {ctx.fillStyle = color; ctx.fillRect(x,y,w,h)}
    ctx.clearRect(0,0,64,64)
    ctx.imageSmoothingEnabled = false
    const {x,y,feet} = pose
    const anchors = [m.left,m.right]
    const floor = m.floor
    const gold = m.breed === 'golden'
    // Lower body extends into the cushion. Only the shoulders and head follow the sway.
    ctx.drawImage(skin[0], 0, 41, 64, 15, 0, 41, 64, 15)
    ctx.drawImage(skin[0], 0, 0, 64, 48, x, y, 64, 48)
    if (pose.closed) {
      // Use the authored eyelids and brow markings, preserving the surrounding tabby stripes.
      for (const a of [19,34]) ctx.drawImage(skin[1],a,24,10,6,a+x,24+y,10,6)
    }
    const pad = m.pad, light = shade(pad,36), dark = shade(pad,-45)
    // Compute the contact surface for each column. Each paw depresses its own well.
    for (let i=2;i<62;i++) {
      const edge = Math.min(i-2,61-i)
      const curve = edge < 1 ? 4 : edge < 3 ? 2 : edge < 6 ? 1 : 0
      const dip = Math.max(...anchors.map((a,j) => Math.max(0, Math.round(feet[j] * (1 - Math.min(1,Math.abs(a-i)/10))))))
      const top = floor + curve + dip, bottom = 63 - Math.floor(curve*.65)
      rect(i,top,1,bottom-top,ink)
      if (!edge) continue
      rect(i,top+1,1,bottom-top-2,dark)
      rect(i,top+1,1,Math.max(1,bottom-top-5),pad)
      if (edge > 2) rect(i,top+1,1,1,light)
      if (edge > 3 && i%5 < 3) rect(i,bottom-4,1,1,'#ffe6b6')
    }
    const fur = gold ? shade(m.coat,37) : '#fff0d6'
    const shadow = gold ? shade(m.coat,-12) : '#d6ad8a'
    anchors.forEach((a,j) => {
      const d = feet[j], spread = d > 1 ? 1 : 0, end = floor + d + 3
      const l = a - 6 - spread, w = 12 + 2 * spread
      rect(a-4,44,8,end-46,shadow)
      rect(a-3,44,6,end-46,fur)
      rect(l+2,end-8,w-4,8,ink)
      rect(l+1,end-7,w-2,6,ink)
      rect(l,end-5,w,4,ink)
      rect(l+2,end-6,w-4,5,shadow)
      rect(l+1,end-5,w-2,3,shadow)
      rect(l+3,end-7,w-6,5,fur)
      rect(l+2,end-6,w-4,4,fur)
      rect(l+1,end-5,w-2,2,fur)
      for (const toe of [-2,2]) rect(a+toe,end-3,1,2,shadow)
      if (d < 0) rect(a-2,end-4,4,2,'#e99688')
    })
    if (pose.heart !== null) {
      const rows = ['0110110','1221221','1322221','1222221','0122210','0012100','0001000']
      rows.forEach((row,v) => [...row].forEach((n,u) => {
        if (n !== '0') rect(54+u,11-pose.heart+v,1,1,[null,ink,'#f47683','#ffe6c5'][n])
      }))
    }
  }
  return { preset, validate, limits, motion, load }
})()
if (typeof module !== 'undefined') module.exports = PetEngine
