const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

const script = fs.readFileSync(require.resolve('../src/renderer/bongo-cat/pixel-stage.js'), 'utf8')

function stage(breed, reduced = false) {
  const nodes = {}
  let time = 0, frame
  const document = {
    addEventListener() {},
    getElementById(id) {
      return nodes[id] ??= {
        id, dataset: {}, addEventListener() {},
        style: {
          setProperty(k, v) { this[k] = String(v) },
          removeProperty(k) { delete this[k] },
        },
      }
    },
  }
  const context = vm.createContext({
    document, matchMedia: () => ({ matches: reduced }), setTimeout() {}, clearTimeout() {},
    performance: { now: () => time },
    requestAnimationFrame(fn) { assert.ok(!frame); frame = fn; return 1 },
  })
  vm.runInContext(script, context)
  nodes.catWrapper.dataset.appearance = breed
  context.updatePetRest(false)
  function paint(at) {
    time = at
    const fn = frame
    frame = undefined
    fn?.(at)
  }
  return { nodes, paint, ...context }
}

test('wardrobe paws move in whole pixels, with synchronized key lights and independent retriggers', () => {
  for (const breed of ['golden', 'bobtail']) {
    const { nodes, paint, animatePixelTap } = stage(breed)
    const left = nodes.pixelPawLeft.style, right = nodes.pixelPawRight.style
    animatePixelTap('left')
    animatePixelTap('right')
    paint(0)
    assert.equal(left.transform, 'translateY(-2px)')
    paint(20)
    assert.equal(left.transform, 'translateY(1px)')
    paint(40)
    assert.equal(left.transform, 'translateY(2px)')
    assert.equal(nodes.pixelKeyLeft.style.opacity, '1')
    animatePixelTap('left')
    paint(41)
    assert.equal(left.transform, 'none')
    assert.equal(nodes.pixelKeyLeft.style.opacity, '0')
    assert.equal(right.transform, 'translateY(2px)')
    assert.equal(nodes.pixelKeyRight.style.opacity, '1')
    paint(61)
    assert.equal(left.transform, 'translateY(2px)')
    assert.equal(nodes.pixelKeyLeft.style.opacity, '1')
    paint(153)
    assert.equal(left.transform, undefined)
    assert.equal(nodes.pixelKeyLeft.style.opacity, undefined)
    assert.equal(right.transform, 'none')
    paint(161)
    assert.equal(right.transform, undefined)
    animatePixelTap('left')
    paint(162)
    assert.equal(left.transform, 'translateY(-2px)')
  }
})

test('rest stops input motion and a wake-up tap does not cancel or replay a blink', () => {
  const { nodes, paint, animatePixelTap, animatePixelClick, updatePetRest } = stage('bobtail')
  animatePixelTap('left')
  animatePixelClick()
  paint(42)
  assert.equal(nodes.pixelBlink.style.opacity, '1')
  animatePixelClick()
  paint(43)
  assert.equal(nodes.pixelBlink.style.opacity, '1')
  updatePetRest(true)
  assert.equal(nodes.pixelBlink.style.opacity, undefined)
  assert.equal(nodes.pixelPosture.style.translate, undefined)
  assert.equal(nodes.pixelPawLeft.style.transform, undefined)
  animatePixelTap('right')
  paint(80)
  assert.equal(nodes.pixelPawRight.style.transform, undefined)
  updatePetRest(false)
  animatePixelTap('right')
  animatePixelClick()
  paint(120)
  assert.equal(nodes.catWrapper.dataset.waking, 'true')
  assert.equal(nodes.pixelPawRight.style.transform, 'translateY(2px)')
  assert.equal(nodes.pixelBlink.style.opacity, undefined)
})

test('reduced motion lights the key without moving the cat', () => {
  const { nodes, paint, animatePixelTap, animatePixelClick } = stage('golden', true)
  animatePixelTap('left')
  animatePixelClick()
  paint(20)
  assert.equal(nodes.pixelKeyLeft.style.opacity, '1')
  assert.equal(nodes.pixelPawLeft.style.transform, undefined)
  assert.equal(nodes.pixelPosture?.style.translate, undefined)
  paint(111)
  assert.equal(nodes.pixelKeyLeft.style.opacity, undefined)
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
