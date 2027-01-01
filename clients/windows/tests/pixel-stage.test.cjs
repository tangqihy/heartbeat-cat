const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const script = fs.readFileSync(require.resolve('../src/renderer/bongo-cat/pixel-stage.js'), 'utf8')

function stage(breed, reduced = false) {
  const nodes = {}
  const document = {
    getElementById(id) {
      return nodes[id] ??= {
        id, dataset: {},
        animate(frames, options) {
          const motion = { frames, options, cancel() { this.cancelled = true } }
          this.motion = motion
          return motion
        },
      }
    },
  }
  const context = vm.createContext({
    document, matchMedia: () => ({ matches: reduced }), setTimeout() {}, clearTimeout() {},
  })
  vm.runInContext(script, context)
  nodes.catWrapper.dataset.appearance = breed
  context.updatePetRest(false)
  return { nodes, ...context }
}

test('wardrobe paws move in whole pixels, with synchronized key lights and independent retriggers', () => {
  for (const breed of ['golden', 'bobtail']) {
    const { nodes, animatePixelTap } = stage(breed)
    animatePixelTap('left')
    const first = nodes.pixelPawLeft.motion
    animatePixelTap('right')
    const other = nodes.pixelPawRight.motion
    assert.equal(first.cancelled, undefined)
    animatePixelTap('left')
    const quick = nodes.pixelPawLeft.motion
    assert.ok(first.cancelled)
    assert.equal(other.cancelled, undefined)
    assert.ok(quick.options.duration < first.options.duration)
    for (const [paw, light] of [[quick, nodes.pixelKeyLeft.motion], [other, nodes.pixelKeyRight.motion]]) {
      assert.ok(paw.frames.every(frame => /^translateY\(-?\d+px\)$/.test(frame.transform) && frame.easing === 'steps(1, end)'))
      assert.equal(paw.frames.find(f => f.transform === 'translateY(2px)').offset, light.frames.find(f => f.opacity === 1).offset)
      assert.equal(paw.frames.at(-1).transform, 'translateY(0px)')
      assert.equal(light.frames.at(-1).opacity, 0)
      assert.equal(paw.options.duration, light.options.duration)
    }
    first.onfinish()
    quick.onfinish()
    animatePixelTap('left')
    assert.equal(nodes.pixelPawLeft.motion.options.duration, first.options.duration)
  }
})

test('rest stops input motion and a wake-up tap does not cancel or replay a blink', () => {
  const { nodes, animatePixelTap, animatePixelClick, updatePetRest } = stage('bobtail')
  animatePixelTap('left')
  animatePixelClick()
  const blink = nodes.pixelBlink.motion
  animatePixelClick()
  assert.equal(nodes.pixelBlink.motion, blink)
  updatePetRest(true)
  assert.ok(blink.cancelled && nodes.pixelPosture.motion.cancelled && nodes.pixelPawLeft.motion.cancelled)
  animatePixelTap('right')
  assert.equal(nodes.pixelPawRight.motion, undefined)
  updatePetRest(false)
  animatePixelTap('right')
  animatePixelClick()
  assert.equal(nodes.catWrapper.dataset.waking, 'true')
  assert.ok(nodes.pixelPawRight.motion)
  assert.equal(nodes.pixelBlink.motion, blink)
})

test('reduced motion lights the key without moving the cat', () => {
  const { nodes, animatePixelTap, animatePixelClick } = stage('golden', true)
  animatePixelTap('left')
  animatePixelClick()
  assert.ok(nodes.pixelKeyLeft.motion)
  assert.equal(nodes.pixelPawLeft.motion, undefined)
  assert.equal(nodes.pixelPosture?.motion, undefined)
})

test('switching scarves repaints the SVG source and restores the local scarf after removal', () => {
  const colors = {}
  const band = { children: [null, ...['fabric', 'trim'].map(key => ({
    setAttribute(name, value) { if (name === 'fill') colors[key] = value },
  }))] }
  const root = {
    dataset: {}, style: { setProperty() {} },
    querySelector: id => id === '#pixelShortScarfFront' ? band : { replaceChildren() {} },
  }
  const outfit = fs.readFileSync(require.resolve('../src/renderer/bongo-cat/pixel-outfit.js'), 'utf8')
  const draw = vm.runInNewContext(outfit + '\ndrawPixelOutfit')
  for (const [item_id, fabric, trim] of [
    ['scarf-rainbow', 'url(#scarfStripes)', '#ffeabd'],
    ['scarf-aurora', '#457993', '#8de0c5'],
    [null, '#a24f3c', '#cf7458'],
  ]) {
    draw(item_id ? [{ slot: 'scarf', item_id }] : [], root)
    assert.equal(root.dataset.collar, item_id ?? '')
    assert.deepEqual(colors, { fabric, trim })
  }
})
