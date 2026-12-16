const typingPreview = document.getElementById('typingPreview')
const petWrapper = document.getElementById('catWrapper')
function isPixelCat() {
  return petWrapper.dataset.appearance !== 'classic'
}

async function refreshPet() {
  const view = await window.heartbeatAPI.catArt()
  if (!view) return
  applyCustomArt(view.custom)
  petWrapper.dataset.scarf = String(view.scarf)
  petWrapper.dataset.appearance = view.appearance === 'custom' && !view.custom ? 'golden' : view.appearance
  petTrial.use(petWrapper.dataset.appearance)
  petTrial.dress()
  if (typeof syncPose === 'function') syncPose()
}
window.heartbeatAPI.onCatAppearance(refreshPet)
void refreshPet()

// Keep strokes local. They should never award energy, change the rest timer or send input.
let lastStroke = -Infinity
let strokes = 0
let strokeEnd
let nuzzle
function strokeCat() {
  if (petTrial.pet()) return
  const now = performance.now()
  if (now - lastStroke < 150) return
  strokes = now - lastStroke < 1500 ? Math.min(3, strokes + 1) : 1
  lastStroke = now
  const sleeping = petWrapper.dataset.rest === 'true' || petWrapper.classList.contains('cat-state-sleeping')
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
  const side = strokes === 2 ? -1 : 1
  const heart = document.getElementById('petHeart')
  heart.style.left = side > 0 ? '82%' : '5%'
  heart.hidden = false
  heart.getAnimations().forEach(animation => animation.cancel())
  nuzzle?.cancel()
  petWrapper.dataset.petted = sleeping ? 'dream' : 'happy'
  if (!quiet) {
    const tilt = sleeping ? 1 : strokes === 3 ? 5 : 3
    const lift = sleeping ? 2 : 6
    nuzzle = petWrapper.animate([
      { transform: 'none' },
      { transform: 'translateY(2px) scaleY(.98)', offset: .2 },
      { transform: 'translateY(-' + lift + 'px) rotate(' + side * tilt + 'deg)', offset: .52 },
      { transform: 'none' },
    ], { duration: sleeping ? 950 : 650, easing: 'steps(12,end)' })
    heart.animate([
      { transform: 'translateY(14px) scale(.55)', opacity: 0 },
      { transform: 'translateY(4px) scale(1.1)', opacity: 1, offset: .24 },
      { transform: 'translateY(-4px)', opacity: 1, offset: .75 },
      { transform: 'translateY(-12px)', opacity: 0 },
    ], { duration: 950, easing: 'steps(15,end)', fill: 'forwards' })
  }
  clearTimeout(strokeEnd)
  strokeEnd = setTimeout(() => {
    delete petWrapper.dataset.petted
    heart.hidden = true
  }, 950)
}
document.getElementById('catsRow').addEventListener('pet-stroke', strokeCat)
petWrapper.addEventListener('keydown', event => {
  if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    strokeCat()
  }
})
