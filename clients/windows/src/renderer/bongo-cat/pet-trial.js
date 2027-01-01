// Only an explicit Pet Studio trial may cover the wardrobe stage.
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
  let model, loading, paint, clock, timer, ticket = 0
  function update() {
    clearTimeout(timer)
    if (!model) return
    const pose = clock.sample(performance.now(), model, mount.dataset.rest === 'true' ? 'sleep' : 'idle', reduced.matches)
    if (!character) paint(ctx,model,pose)
    else {
      Turnaround.paint(ctx,character,model,pose)
      Turnaround.tint(ctx,model)
    }
    timer = setTimeout(update, pose.active ? 16 : 90)
  }
  function fallback() {
    clearTimeout(timer)
    model = null
    delete mount.dataset.trial
    canvas.remove()
  }
  async function activate(next) {
    const id = ++ticket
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
      mount.dataset.trial = 'true'
      update()
    } catch (error) {
      if (id === ticket) { loading = null; fallback() }
      console.warn('Pet renderer unavailable', error)
    }
  }
  window.heartbeatAPI.onStudioPreview(json => {
    try { return activate(json ? PetEngine.validate(JSON.parse(json)) : null) }
    catch { return activate(null) }
  })
  function run(action) {
    if (!model) return false
    clock[action](performance.now())
    update()
    return true
  }
  return {
    press: () => run('press'), pet: () => run('pet'), click: () => run('click'),
  }
})()
