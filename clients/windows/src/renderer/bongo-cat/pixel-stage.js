const pixelStageMount = document.getElementById('pixelStageMount')
if (pixelStageMount) pixelStageMount.outerHTML = `
    <span id="petHeart" aria-hidden="true" hidden>
      <svg viewBox="0 0 13 12" shape-rendering="crispEdges">
        <path fill="#46263b" d="M1 1h1V0h3v1h1v1h1V1h1V0h3v1h1v1h1v4h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4V9H3V8H2V7H1V6H0V2h1z"/>
        <path fill="#ff778a" d="M1 2h1V1h3v1h1v1h1V2h1V1h3v1h1v4h-1v1h-1v1H9v1H8v1H7v1H6v-1H5V9H4V8H3V7H2V6H1z"/>
        <path fill="#fff3c5" d="M2 3h1V2h2v1H3v2H2z"/>
      </svg>
    </span>
    <svg class="cat-svg" id="pixelCat" width="192" height="192" viewBox="0 0 64 64"
      shape-rendering="crispEdges" aria-hidden="true">
      <defs>
        <clipPath id="customEyes"><path d="M16 21h14v12H16zm18 0h14v12H34z"/></clipPath>
        <clipPath id="eyeWindows"><path d="M19 24h10v6H19zm15 0h10v6H34z"/></clipPath>
        <clipPath id="portraitCrop"><rect width="64" height="57"/></clipPath>
        <clipPath id="portraitEyeClip"><path id="portraitEyeWindows" d="M18 22h12v9H18zm15 0h12v9H33z"/></clipPath>
        <linearGradient id="scarfStripes">
          <stop stop-color="#d86859"/><stop offset=".32" stop-color="#d86859"/><stop offset=".32" stop-color="#f3bf68"/>
          <stop offset=".55" stop-color="#f3bf68"/><stop offset=".55" stop-color="#78b89d"/>
          <stop offset=".78" stop-color="#78b89d"/><stop offset=".78" stop-color="#9479bd"/>
        </linearGradient>
        <!-- The front scarf uses neck-local coordinates. Each pose supplies its own chin silhouette. -->
        <g id="pixelShortScarfRear">
          <path fill="#432724" d="M0 1h4v2h22V1h4v4h-3v2H3V5H0z"/>
          <path fill="#783d32" d="M1 2h3v2h22V2h3v2h-3v2H4V4H1z"/>
        </g>
        <g id="pixelShortScarfFront">
          <path fill="#432724" d="M0 0h5v2h4v2h12V3h5V1h4v3h2v1h2v3h2v4h-2v2h-4v-2h-2V8h-3v1H8V8H5V7H2V5H0z"/>
          <path fill="#a24f3c" d="M1 1h4v2h4v2h12V4h5V2h3v3h2v1h2v3h2v3h-4v-1h-2V7h-4v1H8V7H5V6H3V5H1z"/>
          <path fill="#cf7458" d="M3 3h3v2h3v1h11V5h5V4h3v1h-3v1h-5v1H9V6H6V5H3zm26 3h3v2h-3zm2 4h3v1h-3z"/>
          <path fill="#783d32" d="M9 7h15v1H9zm22 4h3v1h-3z"/>
        </g>
        <clipPath id="pixelGoldenChin" clipPathUnits="userSpaceOnUse">
          <path d="M9 33H52V38H48V40H43V42H39V43H34V44H28V43H23V42H19V40H16V38H12V36H9z"/>
        </clipPath>
        <clipPath id="pixelGoldenRestChin" clipPathUnits="userSpaceOnUse">
          <path d="M10 33H53V38H49V40H45V42H41V43H37V44H34V45H30V44H25V43H21V42H18V40H15V38H12V36H10z"/>
        </clipPath>
        <clipPath id="pixelBobtailChin" clipPathUnits="userSpaceOnUse">
          <path d="M12 31H51V36H46V38H43V39H39V41H36V42H28V41H25V40H21V39H18V38H16V36H13V34H12z"/>
        </clipPath>
        <clipPath id="pixelBobtailRestChin" clipPathUnits="userSpaceOnUse">
          <path d="M13 31H52V37H46V39H43V40H39V41H36V43H29V42H25V41H21V40H17V38H15V36H13z"/>
        </clipPath>
      </defs>
      <g id="pixelPosture">
        <g id="pixelWings"></g>
        <g class="pixel-scarf">
          <use class="golden-body pixel-awake" href="#pixelShortScarfRear" x="15" y="39"/>
          <use class="golden-body pixel-asleep" href="#pixelShortScarfRear" x="16" y="39"/>
          <use class="bobtail-body pixel-awake" href="#pixelShortScarfRear" x="15" y="37"/>
          <use class="bobtail-body pixel-asleep" href="#pixelShortScarfRear" x="16" y="37"/>
        </g>
        <g class="portrait-layer">
          <image id="portraitOpen" width="64" height="64" clip-path="url(#portraitCrop)"/>
          <path id="portraitGlints" fill="#fffbe9" opacity=".93"/>
          <g class="pixel-scarf">
            <use href="#pixelShortScarfFront" x="15" y="42"/>
            <use href="#portraitOpen" clip-path="url(#pixelGoldenChin)"/>
          </g>
        </g>
        <image class="custom-body pixel-awake" width="64" height="64" clip-path="url(#portraitCrop)"/>
        <image class="custom-body pixel-asleep" width="64" height="64" clip-path="url(#portraitCrop)"/>
        <image class="golden-body pixel-awake" href="../bongo-cat/sprites/golden.png" width="64" height="64"/>
        <image class="golden-body pixel-asleep" href="../bongo-cat/sprites/golden-rest.png" width="64" height="64"/>
        <image class="bobtail-body pixel-awake" href="../bongo-cat/sprites/bobtail.png" width="64" height="64"/>
        <image class="bobtail-body pixel-asleep" href="../bongo-cat/sprites/bobtail-rest.png" width="64" height="64"/>
        <g class="pixel-scarf">
          <g class="golden-body pixel-awake">
            <use href="#pixelShortScarfFront" x="15" y="39"/>
            <image href="../bongo-cat/sprites/golden.png" width="64" height="64" clip-path="url(#pixelGoldenChin)"/>
          </g>
          <g class="golden-body pixel-asleep">
            <use href="#pixelShortScarfFront" x="16" y="39"/>
            <image href="../bongo-cat/sprites/golden-rest.png" width="64" height="64" clip-path="url(#pixelGoldenRestChin)"/>
          </g>
          <g class="bobtail-body pixel-awake">
            <use href="#pixelShortScarfFront" x="15" y="37"/>
            <image href="../bongo-cat/sprites/bobtail.png" width="64" height="64" clip-path="url(#pixelBobtailChin)"/>
          </g>
          <g class="bobtail-body pixel-asleep">
            <use href="#pixelShortScarfFront" x="16" y="37"/>
            <image href="../bongo-cat/sprites/bobtail-rest.png" width="64" height="64" clip-path="url(#pixelBobtailRestChin)"/>
          </g>
        </g>
        <g id="pixelBlink">
          <image id="customLids" class="custom-body" width="64" height="64" clip-path="url(#customEyes)"/>
          <image id="portraitLids" class="portrait-layer" width="64" height="64" clip-path="url(#portraitEyeClip)"/>
          <g clip-path="url(#eyeWindows)">
            <image class="golden-body" href="../bongo-cat/sprites/golden-rest.png" width="64" height="64"/>
            <image class="bobtail-body" href="../bongo-cat/sprites/bobtail-rest.png" width="64" height="64"/>
          </g>
        </g>
        <path id="pixelBlush" fill="#fa9988" d="M15 32h2v1h-2zm3 0h3v1h-3zm25 0h3v1h-3zm4 0h2v1h-2z"/>
        <path id="pixelPatch" fill="#523333" d="M23 14h6v2h2v4h-3v2h-5v-2h-2v-4h2z"/>
        <g id="pixelHat"></g>
        <g id="pixelGlasses"></g>
        <g id="pixelPin"></g>
        <g id="pixelCollar"></g>
        <image class="pixel-scarf custom-body" href="../bongo-cat/sprites/scarf.png" x="6" y="37" width="52" height="17"/>
      </g>
      <g class="pixel-goal-stars" fill="#e5aa6a">
        <path d="M9 14h2v3h3v2h-3v3H9v-3H6v-2h3zm44-7h2v3h3v2h-3v3h-2v-3h-3v-2h3zm5 16h2v2h2v2h-2v2h-2v-2h-2v-2h2z"/>
      </g>
      <path fill="#202734" d="M7 54h50v2h2v6H5v-6h2z"/>
      <path id="pixelKeyCase" fill="#3b485d" d="M7 56h50v4H7z"/>
      <path id="pixelKeyCaps" fill="#617187" d="M9 55h5v2H9zm6 0h5v2h-5zm6 0h5v2h-5zm6 0h5v2h-5zm6 0h5v2h-5zm6 0h5v2h-5zm6 0h5v2h-5zm6 0h4v2h-4zM10 58h6v1h-6zm7 0h5v1h-5zm6 0h18v1H23zm19 0h5v1h-5zm6 0h6v1h-6z"/>
      <g id="pixelKeyboardDetail"></g>
      <g class="pixel-key-light" id="pixelKeyLeft" fill="#ffcf79"><path d="M16 59h9v1h-9z"/><path class="key-flash" d="M16 61h9v1h-9z"/></g>
      <g class="pixel-key-light" id="pixelKeyRight" fill="#ffcf79"><path d="M39 59h9v1h-9z"/><path class="key-flash" d="M39 61h9v1h-9z"/></g>
      <defs>
        <g id="pixelPaw">
          <path class="pixel-paw-shape" d="M2 1h7v1h2v2h1v4h-2v1H2V8H0V4h1V2h1z"/>
          <path class="pixel-paw-toes" d="M2 6h1v2H2zm4 0h1v2H6zm4 0h1v2h-1z"/>
        </g>
      </defs>
      <g class="pixel-foot" transform="translate(14 48)"><g id="pixelPawLeft"><use href="#pixelPaw"/></g></g>
      <g class="pixel-foot" transform="translate(38 48)"><g id="pixelPawRight"><use href="#pixelPaw"/></g></g>
      <g id="pixelDoze" fill="#9acdce" stroke="#29334b" stroke-width=".4">
        <path d="M53 16h5v2h-2v1h-1v1h3v1h-5v-2h1v-1h1v-1h-2z"/>
        <path d="M56 7h6v2h-2v2h-2v1h4v2h-6v-3h2V9h-2z"/>
      </g>
      <g id="pixelPlant" stroke="#392937" stroke-width=".6">
        <path fill="#cd7455" d="M1 54h10v3h-1v4H3v-4H1z"/>
        <path fill="#ffce7a" d="M2 55h8v1H2z"/>
        <path fill="#9dcc82" d="M5 54v-3H3v-2h3v2h1v3z"/>
        <path class="leaf" fill="#78b783" d="M5 52v-7h2v2h1v-2h3v4H7v3z"/>
        <path class="bud" fill="#f5b470" d="M4 42h4v4H4z"/>
        <path class="bloom" fill="#f69586" d="M4 39h4v2h2v4H8v2H4v-2H2v-4h2zM5 42h2v2H5z" fill-rule="evenodd"/>
      </g>
    </svg>
`
const pixelStageWrapper = document.getElementById('catWrapper')
const pixelPaws = {
  left: document.getElementById('pixelPawLeft'),
  right: document.getElementById('pixelPawRight'),
}
const pixelKeys = {
  left: document.getElementById('pixelKeyLeft'),
  right: document.getElementById('pixelKeyRight'),
}
let wakeTimer
let idleResumeTimer
const inputMotions = new Map()

// Only replace our own input motion. Idle, coaching and wake poses belong to CSS.
function pixelMotion(node, frames, duration, composite = 'replace') {
  inputMotions.get(node)?.cancel()
  const motion = node.animate(frames.map(frame => ({ ...frame, easing: 'steps(1, end)' })), {
    id: 'input-' + node.id, duration, composite,
  })
  inputMotions.set(node, motion)
  motion.onfinish = () => {
    if (inputMotions.get(node) === motion) inputMotions.delete(node)
  }
}

// New portraits keep their body fixed. Only the pixels inside the eye
// windows switch to the matching rest frame during a blink or a nap.
const portraitCats = {
  ragdoll: { fur: '#faf2eb', shade: '#b8a397', eyes: 27, glint: [25, 26, 38], blink: 6.2 },
  british: { fur: '#928c9a', shade: '#504958', eyes: 27, glint: [26, 25, 39], blink: 7.1 },
  luna:    { fur: '#fff3e6', shade: '#d4b6a1', eyes: 26, glint: [25, 24, 39], blink: 5.4 },
  maine:   { fur: '#ddd0bc', shade: '#8c6958', eyes: 29, glint: [26, 28, 39], blink: 7.6 },
}
function setPixelAppearance(breed, faceCode) {
  if (breed === 'studio' && faceCode) return FaceRig.mount(faceCode, showPixelBreed)
  if (typeof FaceRig !== 'undefined' && FaceRig.active) FaceRig.reset()
  showPixelBreed(breed === 'studio' ? 'golden' : breed)
}

function showPixelBreed(breed) {
  const wrap = pixelStageWrapper
  if (wrap.dataset.appearance === breed) return
  wrap.dataset.appearance = breed
  const spec = portraitCats[breed]
  wrap.toggleAttribute('data-portrait', !!spec)
  if (!spec) return
  const stage = document.getElementById('pixelCat')
  stage.style.setProperty('--portrait-fur', spec.fur)
  stage.style.setProperty('--portrait-shade', spec.shade)
  stage.style.setProperty('--portrait-blink', spec.blink + 's')
  stage.style.setProperty('--portrait-glasses', (spec.eyes - 27) + 'px')
  const front = document.getElementById('portraitOpen')
  const lids = document.getElementById('portraitLids')
  const [left, y, right] = spec.glint
  document.getElementById('portraitGlints').setAttribute('d',
    'M' + left + ' ' + y + 'h1v1h-1zM' + right + ' ' + y + 'h1v1h-1z')
  const longHair = breed === 'maine'
  for (const image of [front, lids]) {
    image.setAttribute('y', longHair ? 1 : -1)
    image.setAttribute('height', longHair ? 61 : 64)
  }
  front.setAttribute('class', breed + '-body pixel-awake')
  front.setAttribute('href', typeof studioSprites === 'undefined' ? '../bongo-cat/sprites/' + breed + '.png' : studioSprites[breed])
  lids.setAttribute('href', typeof studioSprites === 'undefined' ? '../bongo-cat/sprites/' + breed + '-rest.png' : studioSprites[breed+'-rest'])
  document.getElementById('portraitEyeWindows').setAttribute('transform', 'translate(0 ' + (spec.eyes - 27) + ')')
}

function applyCustomArt(art) {
  if (!art) return
  const style = document.getElementById('pixelCat').style
  style.setProperty('--custom-paw', art.paw || '#f6ead6')
  style.setProperty('--custom-toe', art.toe || '#c8ab91')
  document.getElementById('customLids').setAttribute('href', art.asleep)
  document.querySelector('.custom-body.pixel-awake').setAttribute('href', art.awake)
  document.querySelector('.custom-body.pixel-asleep').setAttribute('href', art.asleep)
}

function updatePetRest(resting) {
  const previous = pixelStageWrapper.dataset.rest === 'true'
  if (previous === resting && pixelStageWrapper.dataset.rest !== undefined) return
  clearTimeout(wakeTimer)
  delete pixelStageWrapper.dataset.waking
  pixelStageWrapper.dataset.rest = String(resting)
  if (resting) {
    for (const motion of inputMotions.values()) motion.cancel()
    inputMotions.clear()
    clearTimeout(idleResumeTimer)
    delete pixelStageWrapper.dataset.pixelActive
  }
  if (previous && !resting) {
    pixelStageWrapper.dataset.waking = 'true'
    wakeTimer = setTimeout(() => { delete pixelStageWrapper.dataset.waking }, 900)
  }
}

function markPixelInput() {
  if (!pixelStageWrapper.dataset.pixelActive) pixelStageWrapper.dataset.pixelActive = 'true'
  clearTimeout(idleResumeTimer)
  idleResumeTimer = setTimeout(() => { delete pixelStageWrapper.dataset.pixelActive }, 1200)
}

function animatePixelTap(side) {
  if (pixelStageWrapper.dataset.rest === 'true') return
  markPixelInput()
  const paw = pixelPaws[side]
  const key = pixelKeys[side]
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    pixelMotion(key, [{ opacity: 1 }, { opacity: 1 }], 110)
    return
  }
  // During a burst the paw is already near the key. Shorten its next lift
  // instead of snapping from the bottom of one stroke to the top of another.
  const quick = inputMotions.has(paw)
  const portrait = portraitCats[pixelStageWrapper.dataset.appearance]
  const duration = quick ? 112 : portrait ? 196 : 160
  const contact = quick ? .18 : portrait ? .35 : .25
  pixelMotion(paw, [
    { transform: quick ? 'translateY(0px)' : portrait ? 'translateY(-4px)' : 'translateY(-2px)', offset: 0 },
    { transform: 'translateY(1px)', offset: portrait && !quick ? .25 : contact / 2 },
    { transform: 'translateY(2px)', offset: contact },
    { transform: portrait ? 'translateY(-1px)' : 'translateY(1px)', offset: .60 },
    { transform: 'translateY(0px)', offset: .85 },
    { transform: 'translateY(0px)', offset: 1 },
  ], duration)
  pixelMotion(key, [
    { opacity: 0, offset: 0 }, { opacity: 1, offset: contact },
    { opacity: .5, offset: .70 }, { opacity: 0, offset: 1 },
  ], duration)
}

// Keep strokes local. They should never award energy, change the rest timer or send input.
let lastStroke = -Infinity
let strokes = 0
let strokeEnd
let nuzzle
function animatePixelPet() {
  const petWrapper = pixelStageWrapper
  const now = performance.now()
  if (now - lastStroke < 150) return
  strokes = now - lastStroke < 1500 ? Math.min(3, strokes + 1) : 1
  lastStroke = now
  const sleeping = petWrapper.dataset.rest === 'true' || petWrapper.classList.contains('cat-state-sleeping')
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
  const side = strokes === 2 ? -1 : 1
  const heart = document.getElementById('petHeart')
  heart.style.left = side > 0 ? '86%' : '1%'
  heart.hidden = false
  heart.getAnimations().forEach(animation => animation.cancel())
  nuzzle?.cancel()
  petWrapper.dataset.petted = sleeping ? 'dream' : 'happy'
  if (!quiet) {
    const tilt = sleeping ? 1 : strokes === 3 ? 5 : 3
    const classic = petWrapper.dataset.appearance === 'classic'
    const body = classic ? petWrapper : document.getElementById('pixelPosture')
    const lift = sleeping ? 1 : classic ? 6 : 2
    nuzzle = body.animate([
      { transform: 'none' },
      { transform: 'translateY(2px)', offset: .2 },
      { transform: 'translateY(-' + lift + 'px) rotate(' + side * tilt + 'deg)', offset: .52 },
      { transform: 'translateX(' + side + 'px) rotate(' + side * 2 + 'deg)', offset: .76 },
      { transform: 'none' },
    ], { duration: sleeping ? 950 : 780, easing: 'steps(10,end)' })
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

// The wardrobe and local review board exercise the same input and petting motions.
let previewTimer
function previewPixelPose(pose, active) {
  clearInterval(previewTimer)
  if (pixelStageWrapper.dataset.petted) {
    clearTimeout(strokeEnd)
    nuzzle?.cancel()
    delete pixelStageWrapper.dataset.petted
    document.getElementById('petHeart').hidden = true
    lastStroke = -Infinity
  }
  updatePetRest(pose === 'rest')
  if (pose !== 'type' && pose !== 'pet') return
  let side = 'left'
  const play = () => {
    if (!active()) return
    if (pose === 'pet') return animatePixelPet()
    animatePixelTap(side)
    side = side === 'left' ? 'right' : 'left'
  }
  play()
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    previewTimer = setInterval(play, pose === 'pet' ? 1380 : 175)
  }
}

function animatePixelClick() {
  if (pixelStageWrapper.dataset.rest === 'true' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  markPixelInput()
  const body = document.getElementById('pixelPosture')
  pixelMotion(body, [
    { transform: 'translateY(1px)' },
    { transform: 'translateY(2px)' },
    { transform: 'translateY(1px)' },
    { transform: 'translateY(0px)' },
  ], 160, 'add')
  const blink = document.getElementById('pixelBlink')
  if (!pixelStageWrapper.dataset.waking && !inputMotions.has(blink)) {
    pixelMotion(blink, [
      { opacity: 0, offset: 0 }, { opacity: 1, offset: .2 },
      { opacity: 0, offset: .64 }, { opacity: 0, offset: 1 },
    ], 175)
  }
}

// Derive progress from the original clock even after sleep or reopening a window.
let pixelFocusTimer
function showPixelFocus(run) {
  clearTimeout(pixelFocusTimer)
  const now = Date.now()
  if (!run || run.endsAt <= now || run.endsAt <= run.startedAt) {
    delete pixelStageWrapper.dataset.growth
    return
  }
  const step = (run.endsAt - run.startedAt) / 4
  const stage = Math.max(0, Math.min(3, Math.floor((now - run.startedAt) / step)))
  pixelStageWrapper.dataset.growth = String(stage)
  pixelFocusTimer = setTimeout(() => showPixelFocus(run), Math.max(1, run.startedAt + (stage + 1) * step - now))
}
