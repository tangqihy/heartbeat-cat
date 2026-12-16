const pets = [...document.querySelectorAll('.pet')]
const dialog = document.querySelector('dialog')
const movie = document.querySelector('video')
const hint = document.querySelector('#hint')
function defaultHint() { hint.textContent = matchMedia('(pointer:coarse)').matches ? '点点猫爪！' : '试试敲键盘！' }
defaultHint()
let count = 0, reset
function tap(index) {
  pets[index].querySelector('iframe').contentWindow.postMessage('paw', location.protocol === 'file:' ? '*' : location.origin)
  document.querySelector('#hint').textContent = ++count + ' 下 · 喵！'
  clearTimeout(reset)
  reset = setTimeout(() => { defaultHint(); count = 0 }, 2200)
}
pets.forEach((pet,index) => pet.onclick = () => tap(index))
window.addEventListener('keydown', e => {
  if (dialog.open || e.metaKey || e.altKey || e.ctrlKey || e.key.length !== 1 || e.key === ' ' || scrollY > innerHeight) return
  tap(count % 2)
})
document.querySelector('#play').onclick = () => {
  dialog.showModal()
  movie.play().catch(() => {})
}
document.querySelector('#close').onclick = () => dialog.close()
dialog.onclose = () => movie.pause()
const tabs = [...document.querySelectorAll('#switcher button')]
tabs.forEach((tab,i) => tab.onclick = () => {
  tabs.forEach(t => t.setAttribute('aria-pressed',String(t === tab)))
  document.querySelectorAll('article').forEach((a,j) => a.hidden = i !== j)
})
