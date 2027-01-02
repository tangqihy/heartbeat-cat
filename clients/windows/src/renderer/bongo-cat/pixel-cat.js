const typingPreview = document.getElementById('typingPreview')
const petWrapper = document.getElementById('catWrapper')
function isPixelCat() {
  return petWrapper.dataset.appearance !== 'classic'
}

let artRevision = 0
async function refreshPet() {
  const revision = ++artRevision
  const view = await window.heartbeatAPI.catArt()
  if (!view || revision !== artRevision) return
  applyCustomArt(view.custom)
  petWrapper.dataset.scarf = String(view.scarf)
  setPixelAppearance(view.appearance === 'custom' && !view.custom ? 'golden' : view.appearance, view.faceCode)
  if (typeof syncPose === 'function') syncPose()
}
window.heartbeatAPI.onCatAppearance(refreshPet)
window.heartbeatAPI.onOutingAway(away => petWrapper.toggleAttribute('data-away', away))
void refreshPet()

function strokeCat() {
  if (!petWrapper.hasAttribute('data-away') && !petTrial.pet()) animatePixelPet()
}
document.getElementById('catsRow').addEventListener('pet-stroke', strokeCat)
petWrapper.addEventListener('keydown', event => {
  if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    strokeCat()
  }
})
