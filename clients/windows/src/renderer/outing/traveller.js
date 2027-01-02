// Use the actual wardrobe stage, including the worn layers. Only the keyboard
// stays home. The portrait never mirrors, so asymmetrical markings stay put.
async function wardrobeTraveller(home) {
  const mount = document.getElementById('catWrapper')
  const body = document.getElementById('pixelPosture')
  const paws = [document.getElementById('pixelPawLeft'), document.getElementById('pixelPawRight')]
  await setPixelAppearance(home.breed, home.faceCode)
  const breed = mount.dataset.appearance
  mount.dataset.scarf = String(home.scarf)
  mount.style.width = mount.style.height = home.size + 'px'
  drawPixelOutfit(home.outfit || [])
  const sprite = body.querySelector('image.' + breed + '-body.pixel-awake')
  await sprite.decode()
  const unit = home.size / 64
  return s => {
    mount.hidden = s.anticipation || s.home
    if (mount.hidden) return
    const direction = s.dir
    const stride = s.stride
    const step = Math.sin(s.phase)
    const look = s.look * 1.5
    const reach = s.reach * 4 - s.windup * 2
    const x = Math.round(direction * (look + reach + s.weight))
    const y = Math.round(s.sniff * 3 + s.reach * 2 + s.windup - 2 * stride * step * step)
    mount.style.transform = 'translate(' + Math.round(s.x - 32 * unit) + 'px,' + Math.round(s.y - 57 * unit) + 'px)'
    body.setAttribute('transform', 'translate(' + x + ' ' + y + ')')
    paws.forEach((paw, i) => {
      const phase = s.phase + i * Math.PI
      const leading = i === (direction > 0 ? 1 : 0)
      const advance = Math.cos(phase) * stride * Math.min(4, s.stepLength)
      const lift = Math.max(0, Math.sin(phase)) * 5 * stride
      const dx = Math.round(direction * (s.turn + advance + (leading ? s.reach * 6 : 0)))
      const dy = -Math.round(lift + (leading ? s.weight * 2 + s.reach * 4 : 0))
      paw.setAttribute('transform', 'translate(' + dx + ' ' + dy + ')')
    })
    // Local mouth coordinates for the same face used in the dressing room.
    return { x: direction * x, y: y - (breed === 'golden' ? 16 : breed === 'bobtail' ? 18 : 21) }
  }
}
