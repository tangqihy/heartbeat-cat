const { test } = require('node:test')
const assert = require('node:assert/strict')
const { coversDisplay, macFullscreen } = require('../dist/main/fullscreen')
const { catWindowLayout, projectPosition, widgetWindowLayout } = require('../dist/main/cat-layout')
const { catScaleOptions } = require('../dist/main/config-store')

const main = { x: 0, y: 0, width: 2560, height: 1392 }
const portrait = { x: 2560, y: -1282, width: 1440, height: 2512 }
const small = { x: -960, y: 40, width: 960, height: 480 }

function assertInside(bounds, area) {
  assert.ok(Object.values(bounds).every(Number.isInteger))
  assert.ok(bounds.x >= area.x && bounds.y >= area.y)
  assert.ok(bounds.x + bounds.width <= area.x + area.width)
  assert.ok(bounds.y + bounds.height <= area.y + area.height)
}

test('cat stays inside each work area on drop, monitor removal and relaunch at every zoom', () => {
  for (const catOnly of [true, false]) for (const catScale of catScaleOptions) {
    const settings = { catOnly, catScale }
    for (const area of [main, portrait, small]) {
      for (const x of [area.x - 500, area.x + area.width - 10]) {
        for (const y of [area.y - 400, area.y + area.height - 10]) {
          const previous = { x, y, width: 300, height: 360 }
          const layout = catWindowLayout(settings, area, previous)
          assertInside(layout.bounds, area)
          assertInside(catWindowLayout(settings, main, layout.bounds).bounds, main)
          assert.deepEqual(catWindowLayout({ ...settings, position: layout.bounds }, area), layout)
          assert.equal(layout.bounds.width, Math.round((catOnly ? 228 : 300) * layout.zoom))
          if (area !== small) assert.equal(layout.zoom, catScale / 100)
        }
      }
    }
  }
})

test('a short display temporarily limits zoom and a larger one restores the preference', () => {
  const settings = Object.freeze({ catOnly: false, catScale: 200 })
  const fitted = catWindowLayout(settings, small)
  assert.equal(fitted.bounds.height, small.height)
  assert.ok(fitted.zoom < 2)
  const restored = catWindowLayout(settings, portrait, fitted.bounds)
  assert.equal(restored.zoom, 2)
  assertInside(restored.bounds, portrait)
})

test('legacy coordinates, zoom changes and relaunches preserve the bottom center', () => {
  for (const catOnly of [false, true]) {
    const position = { x: 980, y: 680 }
    const { bounds } = catWindowLayout({ position, catScale: 100, catOnly }, main)
    assert.equal(bounds.x, position.x)
    assert.equal(bounds.y + bounds.height, position.y + (catOnly ? 220 : 300))
    const settings = { catScale: 150, catOnly }
    const resized = catWindowLayout(settings, main, bounds)
    assert.equal(resized.bounds.x + resized.bounds.width / 2, bounds.x + bounds.width / 2)
    assert.equal(resized.bounds.y + resized.bounds.height, bounds.y + bounds.height)
    assert.deepEqual(catWindowLayout({ ...settings, position: resized.bounds }, main), resized)
  }
})

test('a widget fits a fallback monitor without losing its portrait placement', () => {
  const bounds = { x: 3400, y: -800, width: 382, height: 556 }
  const saved = { ...bounds, area: portrait }
  const fitted = widgetWindowLayout(100, 556, small, projectPosition(saved, small))
  assertInside(fitted.bounds, small)
  assert.ok(fitted.zoom < 1)
  assert.deepEqual(widgetWindowLayout(100, 556, portrait, projectPosition(saved, portrait)).bounds, bounds)
})

test('full screen requires the full monitor including the taskbar, allowing one pixel of rounding', () => {
  const display = { ...portrait, height: 2560 }
  assert.ok(coversDisplay({ ...display, y: display.y + 1, height: 2558 }, display))
  assert.equal(coversDisplay(portrait, display), false)
  assert.equal(coversDisplay(display, main), false)
  assert.equal(macFullscreen([main, display], display), true)
  assert.equal(macFullscreen([portrait, display], display), false)
  assert.equal(macFullscreen([display], small), false)
})
