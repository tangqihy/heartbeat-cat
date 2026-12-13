const pixelStageMount = document.getElementById('pixelStageMount')
if (pixelStageMount) pixelStageMount.outerHTML = `
    <svg class="cat-svg" id="pixelCat" width="192" height="192" viewBox="0 0 64 64"
      shape-rendering="crispEdges" aria-hidden="true">
      <defs>
        <clipPath id="eyeWindows"><path d="M19 24h10v6H19zm15 0h10v6H34z"/></clipPath>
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
        <image class="custom-body pixel-awake" width="64" height="64"/>
        <image class="custom-body pixel-asleep" width="64" height="64"/>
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
        <g id="pixelBlink" clip-path="url(#eyeWindows)">
          <image class="golden-body" href="../bongo-cat/sprites/golden-rest.png" width="64" height="64"/>
          <image class="bobtail-body" href="../bongo-cat/sprites/bobtail-rest.png" width="64" height="64"/>
        </g>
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
      <rect class="pixel-key-light" id="pixelKeyLeft" x="16" y="56" width="9" height="2" fill="#e5aa6a"/>
      <rect class="pixel-key-light" id="pixelKeyRight" x="39" y="56" width="9" height="2" fill="#e5aa6a"/>
      <defs>
        <g id="pixelPaw">
          <path class="pixel-paw-shape" d="M2 1h7v1h2v2h1v4h-2v1H2V8H0V4h1V2h1z"/>
          <path class="pixel-paw-toes" d="M2 6h1v2H2zm4 0h1v2H6zm4 0h1v2h-1z"/>
        </g>
      </defs>
      <g transform="translate(14 48)"><g id="pixelPawLeft"><use href="#pixelPaw"/></g></g>
      <g transform="translate(38 48)"><g id="pixelPawRight"><use href="#pixelPaw"/></g></g>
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

function applyCustomArt(art) {
  if (!art) return
  document.querySelector('.custom-body.pixel-awake').setAttribute('href', art.awake)
  document.querySelector('.custom-body.pixel-asleep').setAttribute('href', art.asleep)
}

function updatePetRest(resting) {
  const previous = pixelStageWrapper.dataset.rest === 'true'
  if (previous === resting && pixelStageWrapper.dataset.rest !== undefined) return
  clearTimeout(wakeTimer)
  delete pixelStageWrapper.dataset.waking
  pixelStageWrapper.dataset.rest = String(resting)
  if (previous && !resting) {
    pixelStageWrapper.dataset.waking = 'true'
    wakeTimer = setTimeout(() => { delete pixelStageWrapper.dataset.waking }, 900)
  }
}

function markPixelInput() {
  pixelStageWrapper.dataset.pixelActive = 'true'
  clearTimeout(idleResumeTimer)
  idleResumeTimer = setTimeout(() => { delete pixelStageWrapper.dataset.pixelActive }, 1200)
}

function animatePixelTap(side) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  markPixelInput()
  const paw = pixelPaws[side]
  const key = pixelKeys[side]
  for (const animation of [...paw.getAnimations(), ...key.getAnimations()]) animation.cancel()
  paw.animate([
    { transform: 'translateY(-2px)', offset: 0 },
    { transform: 'translateY(2px)', offset: 0.24 },
    { transform: 'translateY(2px)', offset: 0.62 },
    { transform: 'translateY(0)', offset: 1 },
  ], { duration: 156, easing: 'steps(4, end)' })
  key.animate([
    { opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.24 },
    { opacity: 0, offset: 1 },
  ], { duration: 156, easing: 'steps(4, end)' })
}

function animatePixelClick() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  markPixelInput()
  const body = document.getElementById('pixelPosture')
  for (const animation of body.getAnimations()) {
    if (animation.id === 'pixel-click') animation.cancel()
  }
  body.animate([
    { transform: 'translateY(0)' },
    { transform: 'translateY(1px)' },
    { transform: 'translateY(0)' },
  ], { id: 'pixel-click', duration: 160, easing: 'steps(2, end)', composite: 'add' })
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
