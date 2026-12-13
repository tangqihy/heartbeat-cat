const cat = document.getElementById('catWrapper')
cat.dataset.appearance = location.search === '?bobtail' ? 'bobtail' : 'golden'
let left = true
window.tap = () => {
  updatePetRest(false)
  animatePixelTap((left = !left) ? 'left' : 'right')
}
window.addEventListener('message', event => {
  if (event.source === parent && event.data === 'paw') window.tap()
})
