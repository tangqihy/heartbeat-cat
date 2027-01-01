// Coordinates are in the wardrobe sprite's 64 × 64 grid. The outfit stays with
// the cat, and keyboard reactions keep their own animation channel.
const animateAgentEvent = (() => {
  const svg = document.getElementById('pixelCat')
  const effect = document.createElementNS(svg.namespaceURI, 'g')
  effect.id = 'agentEffect'
  effect.style.pointerEvents = 'none'
  svg.append(effect)
  const poses = {
    // Each beat moves the body (x,y) and the two paws (left y, right y).
    start: { ms: 860, color: '#85ddf3', icon: 'M4 2h2v2h2v2h2v2H8v2H6v2H4V9h2V5H4z',
      beats: [[0,0],[0,1],[0,-1,-2],[0,-2,-4,-1],[1,-2,-4,-1],[1,-1,-2],[0,0],[0,0]] },
    work: { ms: 640, color: '#86d5fa', icon: 'M2 6h2v2H2zm4 0h2v2H6zm4 0h2v2h-2z',
      beats: [[0,0],[0,0,-2],[0,1,1,-1],[0,0,0,-3],[0,1,-1,1],[0,0,-2],[0,1,1],[0,0]] },
    waiting: { ms: 1460, color: '#ffcc70', icon: 'M4 2h6v1h1v4H9v1H8v1H6V7h1V6h2V4H5v2H3V3h1zm2 9h2v2H6z',
      beats: [[0,0],[1,0],[2,-1,0,-3],[2,-1,0,-6],[2,-1,0,-5],[2,-1,0,-3],[2,-1,0,-6],[2,-1,0,-4],[1,0,0,-2],[0,0],[0,0]] },
    done: { ms: 1340, color: '#96e69d', icon: 'M2 7h2v1h1v1h1V7h2V5h2V3h2v4h-2v2H8v2H6v1H4v-2H2z',
      beats: [[0,0],[0,2,1,1],[0,-1,-2,-2],[0,-3,-6,-6],[0,-4,-7,-7],[0,-3,-6,-6],[0,0,-1,-1],[0,1,1,1],[0,-1,-3,-3],[0,-2,-4,-4],[0,0],[0,0]] },
    failed: { ms: 1100, color: '#ff8d83', icon: 'M6 2h3v5H8v2H6zm0 9h3v2H6z',
      beats: [[0,0],[-1,-1,-2,-2],[2,-1,-3,-3],[-2,0,-1,-1],[2,0],[-1,1],[1,1],[0,2,1,1],[0,1],[0,0]] },
    cancelled: { ms: 970, color: '#cbb8ed', icon: 'M4 4h6v6H4z',
      beats: [[0,0],[0,1,0,1],[0,2,1,1],[0,2,1,1],[0,2,1,1],[0,1],[0,0]] },
  }
  const active = new Set()
  let lastWork = -Infinity
  function stop() {
    for (const motion of active) motion.cancel()
    active.clear()
    effect.replaceChildren()
  }
  new MutationObserver(() => {
    if (petWrapper.hasAttribute('data-away') || petWrapper.dataset.rest === 'true') stop()
  }).observe(petWrapper, { attributes: true, attributeFilter: ['data-rest','data-away'] })

  return kind => {
    const pose = poses[kind]
    if (!pose || !isPixelCat() || petWrapper.hasAttribute('data-away') || petWrapper.dataset.rest === 'true') return
    if (kind === 'work' && performance.now() - lastWork < 2400) return
    if (kind === 'work') lastWork = performance.now()
    stop()
    const { ms, beats, color, icon } = pose
    effect.innerHTML = '<g transform="translate(55 3)"><path fill="#34283d" d="M2 0h10v1h2v12h-2v1H6v1H4v1H2v-3H0V2h2z"/><path fill="' + color + '" d="' + icon + '"/></g>'
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    function play(node,frames,composite='replace') {
      const motion = node.animate(frames.map(f => ({...f,easing:'steps(1, end)'})), {
        id: 'agent-' + kind, duration: ms, composite,
      })
      active.add(motion)
      motion.onfinish = () => {
        active.delete(motion)
        if (node === effect) effect.replaceChildren()
      }
    }
    play(effect, reduced ? [{opacity:1},{opacity:1}] : [
      {transform:'translateY(3px)'}, {transform:'translateY(1px)',offset:.06},
      {transform:'translateY(0px)',offset:.12}, {transform:'translateY(-1px)',offset:.57},
      {transform:'translateY(-2px)',offset:.84}, {opacity:0,offset:1},
    ])
    if (reduced || petWrapper.dataset.waking || petWrapper.dataset.coaching) return
    markPixelInput()
    const move = (x,y) => ({transform:'translate('+x+'px,'+y+'px)'})
    play(document.getElementById('pixelPosture'), beats.map(([x,y])=>move(x,y)), 'add')
    play(pixelPaws.left, beats.map(([, ,y=0])=>move(0,y)), 'add')
    play(pixelPaws.right, beats.map(([, , ,y=0])=>move(0,y)), 'add')
    if (kind === 'done') {
      const sparkle = document.createElementNS(svg.namespaceURI,'path')
      sparkle.setAttribute('fill','#ffd26f')
      sparkle.setAttribute('d','M6 11h2v2h2v2H8v2H6v-2H4v-2h2zM11 5h2v2h-2zM56 25h2v2h2v2h-2v2h-2v-2h-2v-2h2z')
      effect.append(sparkle)
      play(sparkle, [{opacity:0},{opacity:1,offset:.16},{opacity:0,offset:.52},{opacity:1,offset:.68},{opacity:0}])
    }
    if (['done','failed','cancelled'].includes(kind) && petWrapper.dataset.appearance !== 'custom') {
      play(document.getElementById('pixelBlink'), [
        {opacity:0},{opacity:1,offset:.16},{opacity:0,offset:kind==='cancelled' ? .68 : .4},{opacity:0},
      ])
    }
  }
})()
