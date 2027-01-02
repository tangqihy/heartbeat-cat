// Renderer-independent motion sampling. Clock values are monotonic milliseconds.
const PetEngine = (() => {
  const breeds = ['golden', 'bobtail']
  const limits = { left: [15, 25], right: [39, 49], floor: [51, 54], depth: [1, 4], recovery: [90, 260] }
  function preset(breed = 'golden') {
    if (!breeds.includes(breed)) throw Error('[[workshop.unknownBase]]')
    const gold = breed === 'golden'
    return { version: 1, breed, left: gold ? 20 : 21, right: gold ? 44 : 43, floor: 52,
      depth: 3, recovery: gold ? 180 : 140, coat: gold ? '#da944c' : '#996948',
      pad: gold ? '#74b4a2' : '#da897a', eyes: gold ? '#939c69' : '#b1a751' }
  }
  function validate(input) {
    if (!input || input.version !== 1 || !breeds.includes(input.breed)) throw Error('[[workshop.requiresPetStudioV1File]]')
    const model = preset(input.breed)
    for (const [key, [min, max]] of Object.entries(limits)) {
      const value = input[key]
      if (!Number.isInteger(value) || value < min || value > max) throw Error(key + ' [[workshop.outRange]] ' + min + '–' + max)
      model[key] = value
    }
    for (const key of ['coat', 'pad', 'eyes']) {
      if (typeof input[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[key])) throw Error('[[workshop.invalidColor]]')
      model[key] = input[key]
    }
    return model
  }
  const smooth = value => {
    const t = Math.max(0, Math.min(1, value))
    return t*t*(3-2*t)
  }
  // First contact is immediate. The cushion holds briefly, unloads, then lifts the toes.
  function contact(t, depth, lift) {
    if (t < 0 || t >= 1) return 0
    if (t < .24) return depth
    if (t < .68) return depth - (depth + lift) * smooth((t-.24)/.44)
    return -lift * (1-smooth((t-.68)/.32))
  }
  function motion() {
    const times = [-Infinity, -Infinity], periods = [Infinity,Infinity]
    let side = 0, touched = -Infinity, first = -Infinity, last = -Infinity, mouse = -Infinity
    // A small history for the much slower shoulder impulse. Never replay queued inputs.
    const beats = []
    return {
      press(now) {
        if (now-last > 480) { first = now; beats.length = 0 }
        last = now
        periods[side] = now-times[side]
        times[side] = now
        beats.push({at:now, sign:side ? 1 : -1})
        if (beats.length > 16) beats.shift()
        side = 1-side
      },
      pet(now) {
        // Let a stroke finish instead of snapping back to neutral on rapid clicks.
        if (now-touched >= 880) touched = now
      },
      click(now) { mouse = now },
      sample(now, model, mode = 'idle', reduced = false) {
        const gold = model.breed === 'golden', sleeping = mode === 'sleep'
        const affection = mode === 'pet' ? now % 1550 : now-touched
        const happy = affection >= 0 && affection < 880
        const age = now-last
        const still = reduced || sleeping
        const pressure = times.map((time, i) => {
          if (still) return 0
          const duration = Math.min(model.recovery, Math.max(95, periods[i]*.92))
          return contact((now-time)/duration, model.depth, periods[i] < 170 ? 1 : 2)
        })
        // Transfer weight towards the planted foreleg. Opposing impulses overlap and
        // cancel at high cadence, keeping the face steady while the paws keep up.
        function weight(delay) {
          let total = 0
          for (const beat of beats) {
            const t = (now-beat.at-delay)/(gold ? 335 : 285)
            if (t > 0 && t < 1) total += beat.sign * Math.sin(t*Math.PI)**2
          }
          return Math.max(-1,Math.min(1,total))
        }
        const lean = still ? 0 : weight(0)
        const shoulder = Math.round(lean)
        const plant = smooth((now-first)/95)*(1-smooth((age-180)/260))
        const feet = pressure.map(v => Math.round(v) || 0)
        // Chest initiates the breath. The chin follows a fraction later.
        const cycle = gold ? 780 : 570
        const breathe = Math.sin(now/cycle)*.85
        const chest = reduced ? 0 : Math.sin((now+115)/cycle)*.7*(1-plant)
          + plant*.45 + Math.max(0,...pressure)*.12
        // Nuzzle into the hand, roll back more gently, then settle into the
        // current breathing phase. The chin moves much less than the ears.
        const stroke = happy && !still ? affection/880 : 0
        const rub = stroke < .32 ? smooth(stroke/.32)
          : stroke < .72 ? 1-1.72*smooth((stroke-.32)/.40)
          : -.72*(1-smooth((stroke-.72)/.28))
        const settle = smooth(stroke/.16)*(1-smooth((stroke-.78)/.22))
        const idleY = breathe*(1-plant)+plant
        // No rate threshold for eyelids. The preview loop must not contain a blink.
        const blink = mode === 'idle' && age > 900 && (now+1750) % (gold ? 6250 : 5350) < 135
        const earTime = Math.min(now-mouse, now-first, (now+800) % (gold ? 8400 : 5700))
        const twitch = still || earTime >= 310 ? 0 : earTime < 110 ? 2 : earTime < 190 ? 1 : earTime < 250 ? -1 : 0
        const tail = still ? 0 : Math.round(Math.sin(now/(gold ? 630 : 395))*(gold ? 2 : 1)) + (happy ? 1 : 0)
        return {
          feet, shoulder, tail, pressure, lean, chest,
          follow: still ? 0 : weight(38)*(1-.75*settle),
          roll: rub*(gold ? .105 : .125)+lean*.022*(1-settle),
          sway: rub*.85,
          ears: [settle*(1-rub), twitch+settle*(1+rub)],
          closed: sleeping || happy || (!reduced && blink),
          x: still ? 0 : Math.round(weight(38)),
          y: reduced ? 0 : sleeping ? 2+breathe : idleY*(1-settle)+settle*.55,
          heart: happy ? reduced ? 0 : Math.floor(affection/95) : null,
          active: !reduced && (age < 530 || happy || earTime < 310)
        }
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
  function texture(image, m, filter) {
    const c = canvas(), ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.filter = filter
    ctx.drawImage(image, 0, 0, 64, 64)
    ctx.filter = 'none'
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
  // 64px registration maps. Each chin interval is [left,right) for one scanline.
  const masks = {
    golden: {
      chin: [[11,50],[12,49],[14,47],[15,45],[17,44],[20,42],[23,39],[27,35]],
      ear: [14,16,18,20,22,23,24,24,23,22,21,20,18,16],
      crown: 7, center: 31
    },
    bobtail: {
      chin: [[16,46],[17,45],[19,43],[21,42],[24,39],[26,36],[29,34]],
      ear: [17,19,20,21,21,23,24,25,25,24,23,22,20,18],
      crown: 6, center: 31
    }
  }
  function split(skin, model) {
    const gold = model.breed === 'golden'
    const mask = masks[model.breed]
    const parts = {head:canvas(), body:canvas(), ears:[canvas(),canvas()], rest:skin[1]}
    const head = parts.head.getContext('2d'), body = parts.body.getContext('2d')
    head.drawImage(skin[0],0,0,64,36,0,0,64,36)
    mask.chin.forEach(([l,r],i) => head.drawImage(skin[0],l,36+i,r-l,1,l,36+i,r-l,1))
    // Draw a neck under the jaw so shoulder travel cannot expose a second chin.
    body.drawImage(skin[0],0,36,64,21,0,36,64,21)
    mask.chin.forEach(([l,r],i) => {
      body.clearRect(l,36+i,r-l,1)
      if (i >= 2) {
        body.fillStyle = shade(model.coat,-24)
        body.fillRect(l,36+i,r-l,1)
      }
    })
    if (!gold) {
      // Remove the baked-in tail. Its moving replacement sits behind the rump.
      for (let row=36;row<57;row++) {
        const cut = row < 43 ? 49 : row < 46 ? 49 : 50
        body.clearRect(cut,row,64-cut,1)
        if (row>=43) { body.fillStyle = ink; body.fillRect(cut-1,row,1,1) }
      }
    }
    for (let i=0;i<2;i++) {
      const ear = parts.ears[i].getContext('2d')
      mask.ear.forEach((edge,row) => {
        const start = i ? 2*mask.center-edge : 0
        const width = i ? 64-start : edge
        const y = row+mask.crown
        ear.drawImage(skin[0],start,y,width,1,start,y,width,1)
        head.clearRect(start,y,width,1)
      })
    }
    return parts
  }
  function drawEars(ctx, parts, model, pose) {
    const {crown} = masks[model.breed]
    parts.ears.forEach((ear,i) => {
      const shift = (i ? 1 : -1)*pose.ears[i]
      if (!shift) { ctx.drawImage(ear,pose.x,pose.y); return }
      // Fold from the tip, keeping the root and the brow seam exactly registered.
      for (let row=0;row<14;row++) {
        const dx = Math.round(shift*Math.max(0,1-row/6))
        ctx.drawImage(ear,0,crown+row,64,1,pose.x+dx,pose.y+crown+row,64,1)
      }
    })
  }
  function drawTail(rect, m, bend) {
    const golden = m.breed === 'golden'
    const path = golden
      ? [[51,51],[54,50],[56,48],[58,46],[59,43],[59,40],[58,37],[56,35],[54,34]]
      : [[46,50],[49,49],[51,47],[52,45],[53,43],[53,41]]
    const points = path.map(([x,y],i) => [x+Math.round(bend*(i/(path.length-1))**2),y])
    // Two passes keep the outline continuous at the joints.
    for (const border of [1,0]) points.forEach(([x,y],i) => {
      const radius = (golden ? 3 : 2) + border
      const color = border ? ink : shade(m.coat, golden ? i>=7 ? -49 : -5 : i===3 ? -48 : 14)
      rect(x-radius,y-radius+1,radius*2+1,radius*2-1,color)
      rect(x-radius+1,y-radius,radius*2-1,radius*2+1,color)
      if (!border && i>2) rect(x+radius-1,y-1,1,2,shade(m.coat,30))
    })
  }
  function drawForeleg(rect,m,pose,j) {
    const gold = m.breed === 'golden', sign = j ? 1 : -1
    const d = pose.feet[j], a = j ? m.right : m.left
    const root = a+sign*2+pose.shoulder
    const end = m.floor+d+3
    const top = 43+(pose.shoulder === sign ? 1 : 0)
    const fur = shade(m.coat,gold ? 17 : 6), shadow = shade(m.coat,-36)
    for (let y=top;y<end-3;y++) {
      const t = (y-top)/(end-3-top)
      const x = Math.round(root*(1-t)+a*t)
      const width = t<.3 ? 3 : 4
      rect(x-width,y,2*width+1,1,shadow)
      rect(x-width+1,y,2*width-1,1,fur)
      if (!gold && (y===top+1 || y===top+4)) rect(x+(j ? -1 : -width),y,width+2,1,shade(m.coat,-52))
      if (t>.32) rect(x+sign*width,y,1,1,ink)
    }
  }
  function drawPaw(rect,m,d,a) {
    const gold = m.breed === 'golden'
    const fur = gold ? shade(m.coat,37) : '#fff0d6'
    const shadow = gold ? shade(m.coat,-12) : '#d6ad8a'
    const compressed = d >= 2
    const radius = compressed ? 7 : d<0 ? 5 : 6
    const end = m.floor+d+3, height = compressed ? 7 : 8
    // The toe line stays in contact with the pad as the paw broadens under load.
    for (let row=0;row<height;row++) {
      const y = end-height+row
      const inset = row===0 ? 3 : row===1 || row===height-1 ? 1 : 0
      const half = radius-inset
      rect(a-half,y,2*half,1,ink)
      if (row===0 || row===height-1) continue
      rect(a-half+1,y,half*2-2,1,shadow)
      if (row<height-2) rect(a-half+1,y,half*2-3,1,fur)
    }
    for (const x of [-2,2]) rect(a+x,end-3,1,2,shadow)
    if (d < 0) rect(a-2,end-4,4,2,'#e99688')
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
    return (ctx, model, pose, outfit) => {
      const filter = outfit?.coat || 'none'
      const key = [model.breed,model.coat,model.eyes,filter].join()
      if (key !== cache) { skin = split(assets[model.breed].map(image => texture(image, model, filter)), model); cache = key }
      paint(ctx, model, pose, skin, outfit)
    }
  }
  function paint(ctx, m, pose, skin, outfit) {
    const rect = (x,y,w,h,color) => {ctx.fillStyle = color; ctx.fillRect(x,y,w,h)}
    ctx.clearRect(0,0,64,64)
    ctx.imageSmoothingEnabled = false
    const {x,y,feet} = pose
    const anchors = [m.left,m.right]
    const gold = m.breed === 'golden'
    const layer = (name, dx, dy) => outfit?.(ctx,name,dx,dy)
    drawTail(rect,m,pose.tail)
    layer('back',pose.shoulder,0)
    ctx.drawImage(skin.body,pose.shoulder,0)
    // Upper arms tuck under the scarf, toes always sit in front of it.
    for (let j=0;j<2;j++) drawForeleg(rect,m,pose,j)
    layer('neck',pose.shoulder,gold ? 39 : 37)
    drawEars(ctx,skin,m,pose)
    ctx.drawImage(skin.head,x,y)
    if (pose.closed) {
      for (const a of [19,34]) ctx.drawImage(skin.rest,a,24,10,6,a+x,24+y,10,6)
    }
    layer('head',x,y)
    drawCushion(rect,m,feet)
    anchors.forEach((a,j) => drawPaw(rect,m,feet[j],a))
    if (pose.heart !== null) {
      const rows = ['0110110','1221221','1322221','1222221','0122210','0012100','0001000']
      rows.forEach((row,v) => [...row].forEach((n,u) => {
        if (n !== '0') rect(54+u,11-pose.heart+v,1,1,[null,ink,'#f47683','#ffe6c5'][n])
      }))
    }
  }
  function drawCushion(rect,m,feet) {
    const anchors = [m.left,m.right], floor = m.floor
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
  }
  function cushion(ctx,m,feet=[0,0]) {
    ctx.clearRect(0,0,64,64)
    drawCushion((x,y,w,h,color) => {ctx.fillStyle=color;ctx.fillRect(x,y,w,h)},m,feet)
  }
  return { preset, validate, limits, motion, load, cushion }
})()
if (typeof module !== 'undefined') module.exports = PetEngine
