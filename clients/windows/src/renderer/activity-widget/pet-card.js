(() => {
  const petApi = window.activityWidget
  const card = document.getElementById('catWrapper')
  let side = 'left'

  function update(view) {
    if (!view) return
    applyCustomArt(view.custom)
    setPixelAppearance(view.appearance === 'classic' || (view.appearance === 'custom' && !view.custom)
      ? 'golden' : view.appearance, view.faceCode)
    card.dataset.scarf = String(view.scarf && view.appearance !== 'classic')
    updatePetRest(view.resting)
  }

  petApi.onPet(update)
  petApi.onOutfit(drawPixelOutfit)
  petApi.onRoutine(view => updatePetRest(Boolean(view.rest)))
  petApi.onPetInput(type => {
    if (card.dataset.rest === 'true' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (type === 'keyboard') {
      animatePixelTap(side)
      side = side === 'left' ? 'right' : 'left'
    } else if (type === 'mouse') {
      animatePixelClick()
    }
  })
  void petApi.getPet().then(update).catch(() => {})
})()
