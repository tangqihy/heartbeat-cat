// Temporary Studio layer. All wardrobe and legacy animation state stays mounted underneath.
const petTrial = (() => {
  const mount = document.getElementById('catWrapper')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let model, loading, paint, clock, timer, ticket = 0
  function update() {
    clearTimeout(timer)
    if (!model) return
    const pose = clock.sample(performance.now(), model, mount.dataset.rest === 'true' ? 'sleep' : 'idle', reduced.matches)
    paint(ctx, model, pose)
    timer = setTimeout(update, pose.active ? 16 : 100)
  }
  window.heartbeatAPI.onStudioPreview(async json => {
    const id = ++ticket
    if (!json) {
      clearTimeout(timer)
      model = null
      delete mount.dataset.trial
      canvas.remove()
      return
    }
    try {
      const next = PetEngine.validate(JSON.parse(json))
      loading ??= PetEngine.load()
      paint = await loading
      if (id !== ticket) return
      if (!model) clock = PetEngine.motion()
      model = next
      if (!canvas.isConnected) mount.append(canvas)
      mount.dataset.trial = 'true'
      update()
    } catch (error) { loading = null; console.warn('Studio preview unavailable', error) }
  })
  function run(action) {
    if (!model) return false
    clock[action](performance.now())
    update()
    return true
  }
  return { press: () => run('press'), pet: () => run('pet') }
})()
