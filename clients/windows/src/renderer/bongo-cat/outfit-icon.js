// Render the same local paths as the live preview, cropped around the relevant slot.
const outfitIcons = new Map()
function outfitIcon(item) {
  const id = item.item_id || item.id
  const slot = item.category || item.slot
  if (outfitIcons.has(id)) return outfitIcons.get(id)
  const views = {
    hat: '16 0 32 19', glasses: '13 18 37 22', keyboard: '3 48 58 20',
    color: '6 4 52 54', scarf: '13 35 39 22', accessory: '0 26 64 35',
    'acc-bow': '40 9 14 14', 'acc-flower': '40 9 14 14', 'acc-halo': '15 -5 34 18',
    'acc-bell': '9 37 13 14', 'scarf-bowtie': '20 39 22 15', 'scarf-tie': '24 42 14 13',
  }
  if (!Object.hasOwn(views, slot)) return gameIcon(slot, 32)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', Object.hasOwn(views, id) ? views[id] : views[slot])
  svg.setAttribute('shape-rendering', 'crispEdges')
  svg.setAttribute('width', '64')
  svg.setAttribute('height', '40')
  svg.setAttribute('aria-hidden', 'true')
  for (const key of ['Hat', 'Glasses', 'Pin', 'Wings', 'Collar', 'KeyboardDetail']) {
    const group = document.createElementNS(svg.namespaceURI, 'g')
    group.id = 'pixel' + key
    svg.append(group)
  }
  drawPixelOutfit([{ slot, item_id: id }], svg)
  for (const group of svg.children) group.removeAttribute('id')
  if (slot === 'scarf' && !['scarf-tie', 'scarf-bowtie'].includes(id)) {
    const band = document.getElementById('pixelShortScarfFront').cloneNode(true)
    band.removeAttribute('id')
    band.setAttribute('transform', 'translate(15 38)')
    if (id === 'scarf-rainbow') band.children[1].setAttribute('fill', 'url(#scarfStripes)')
    if (id === 'scarf-aurora') {
      band.children[1].setAttribute('fill', '#457993')
      band.children[2].setAttribute('fill', '#8de0c5')
    }
    svg.append(band)
  } else if (slot === 'keyboard') {
    for (const [key, property] of [['Caps', '--keyboard-key'], ['Case', '--keyboard-case']]) {
      const part = document.getElementById('pixelKey' + key).cloneNode()
      part.removeAttribute('id')
      part.setAttribute('fill', svg.style.getPropertyValue(property))
      svg.prepend(part)
    }
  } else if (slot === 'color') {
    const cat = document.querySelector('#pixelPosture > image.golden-body.pixel-awake').cloneNode()
    cat.removeAttribute('class')
    cat.style.filter = 'var(--coat)'
    svg.append(cat)
    if (id === 'color-calico') {
      const patch = document.getElementById('pixelPatch').cloneNode()
      patch.removeAttribute('id')
      svg.append(patch)
    }
  }
  const markup = svg.outerHTML
  outfitIcons.set(id, markup)
  return markup
}
