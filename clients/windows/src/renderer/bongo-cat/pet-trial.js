// Keep the SVG stage mounted for legacy cats, equipped paths and focus feedback.
const petTrial = (() => {
  const mount = document.getElementById('catWrapper')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.scale(2,2)
  ctx.imageSmoothingEnabled=false
  const rigs=new Map()
  let character
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let model, desktop, trial, loading, paint, clock, timer, ticket = 0
  let outfit, away = false
  window.heartbeatAPI.onOutingAway(next => {
    away = next
    mount.toggleAttribute('data-away', next)
    update()
  })
  function update() {
    clearTimeout(timer)
    if (!model) return
    const pose = clock.sample(performance.now(), model, mount.dataset.rest === 'true' ? 'sleep' : 'idle', reduced.matches)
    if (away) {
      PetEngine.cushion(ctx,model)
      return
    }
    if (!character) paint(ctx,model,pose,trial ? undefined : outfit)
    else {
      Turnaround.paint(ctx,character,model,pose,trial ? undefined : outfit)
      if (trial) Turnaround.tint(ctx,model)
    }
    timer = setTimeout(update, pose.active ? 16 : 90)
  }
  function fallback() {
    clearTimeout(timer)
    model = null
    delete mount.dataset.trial
    delete mount.dataset.knead
    canvas.remove()
  }
  async function activate() {
    const id = ++ticket
    const next = trial || desktop
    if (!next) return fallback()
    try {
      loading ??= PetEngine.load()
      paint = await loading
      if (id !== ticket) return
      if (!rigs.has(next.breed)) rigs.set(next.breed,Turnaround.load(next.breed).catch(()=>null))
      const rig=await rigs.get(next.breed)
      if (id !== ticket) return
      if (model?.breed !== next.breed) clock = PetEngine.motion()
      character=rig
      model = next
      if (!canvas.isConnected) mount.append(canvas)
      if (trial) mount.dataset.trial = 'true'
      else delete mount.dataset.trial
      mount.dataset.knead = 'true'
      update()
    } catch (error) {
      if (id === ticket) { loading = null; fallback() }
      console.warn('Pet renderer unavailable', error)
    }
  }
  window.heartbeatAPI.onStudioPreview(json => {
    try { trial = json ? PetEngine.validate(JSON.parse(json)) : null }
    catch { trial = null }
    return activate()
  })
  function use(breed) {
    desktop = ['golden','bobtail'].includes(breed) ? PetEngine.preset(breed) : null
    if (!trial) void activate()
  }
  function run(action) {
    if (!model) return false
    clock[action](performance.now())
    update()
    return true
  }
  return {
    use, press: () => run('press'), pet: () => run('pet'), click: () => run('click'),
    dress() { outfit = kneadingOutfit(mount); update() }
  }
})()

// Reuse only paths drawn by pixel-outfit, never read downloaded markup or image URLs.
function kneadingOutfit(mount) {
  const root = document.getElementById('pixelCat')
  const collar = root.dataset.collar
  const scarf = !['scarf-bowtie','scarf-tie'].includes(collar) &&
    (mount.dataset.scarf === 'true' || collar?.startsWith('scarf-'))
  const paths = id => {
    const group = root.querySelector('#'+id)
    return Array.from(group.querySelectorAll('path'), (element,i) => {
      const path = new Path2D()
      path.addPath(new Path2D(element.getAttribute('d')), element.transform.baseVal.consolidate()?.matrix || new DOMMatrix())
      let fill = element.getAttribute('fill')
      const stroke = element.getAttribute('stroke')
      if (id === 'pixelShortScarfFront') {
        if (collar === 'scarf-aurora') fill = [null,'#457993','#8de0c5'][i] || fill
        if (collar === 'scarf-rainbow') fill = [null,'rainbow','#ffeabd'][i] || fill
      }
      return {path,fill,stroke,rule:element.getAttribute('fill-rule') || 'nonzero'}
    })
  }
  const back = paths('pixelWings')
  const band = scarf ? paths('pixelShortScarfFront') : []
  const chest = paths('pixelCollar')
  const head = [...paths('pixelHat'),...paths('pixelGlasses'),...paths('pixelPin')]
  if (root.dataset.calico === 'true') {
    const patch = root.querySelector('#pixelPatch')
    head.unshift({path:new Path2D(patch.getAttribute('d')),fill:patch.getAttribute('fill')})
  }
  function draw(ctx, parts, x, y) {
    if (!parts.length) return
    ctx.save()
    ctx.translate(x,y)
    for (const {path,fill,stroke,rule} of parts) {
      if (fill && fill !== 'none') {
        if (fill === 'rainbow') {
          const stripes = ctx.createLinearGradient(0,0,35,0)
          ;['#d86859','#f3bf68','#78b89d','#9479bd'].forEach((color,i) => {
            stripes.addColorStop(i/4,color)
            stripes.addColorStop((i+1)/4,color)
          })
          ctx.fillStyle = stripes
        } else ctx.fillStyle = fill
        ctx.fill(path,rule)
      }
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(path) }
    }
    ctx.restore()
  }
  const outfit = (ctx,layer,x,y) => {
    if (layer === 'back') draw(ctx,back,x,y)
    if (layer === 'neck') {
      draw(ctx,band,15+x,y)
      draw(ctx,chest,x,0)
    }
    if (layer === 'head') draw(ctx,head,x,y)
  }
  outfit.coat = root.style.getPropertyValue('--coat') || 'none'
  return outfit
}
