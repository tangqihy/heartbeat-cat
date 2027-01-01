// Coordinates are on the same 64 × 64 grid as pixel-stage. Only local artwork
// is used here; catalog identifiers never become markup or SVG URLs.
function paintPixelScarf(band, scarf) {
  // SVG <use> instances do not share the definition's ancestor selectors.
  // Paint the source paths directly, including when reverting to the local scarf.
  const [fabric, trim] = scarf === 'scarf-rainbow' ? ['url(#scarfStripes)', '#ffeabd']
    : scarf === 'scarf-aurora' ? ['#457993', '#8de0c5'] : ['#a24f3c', '#cf7458']
  band.children[1].setAttribute('fill', fabric)
  band.children[2].setAttribute('fill', trim)
}

function drawPixelOutfit(items, root = document.getElementById('pixelCat')) {
  const outfit = new Map(items.map(item => [item.slot, item.item_id]))
  const ink = '#382834', cream = '#ffedc6', gold = '#efb755', rose = '#db675d'
  const teal = '#81c6ac', plum = '#8467ac', blue = '#6087ac'
  const layer = id => {
    const group = root.querySelector('#' + id)
    group.replaceChildren()
    return (d, fill, edge = false) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', d)
      path.setAttribute('fill', fill)
      if (edge) path.setAttribute('stroke', ink)
      group.append(path)
      return path
    }
  }
  const hat = layer('pixelHat')
  const glasses = layer('pixelGlasses')
  const pin = layer('pixelPin')
  const wings = layer('pixelWings')
  const collar = layer('pixelCollar')
  const keys = layer('pixelKeyboardDetail')
  const cap = outfit.get('hat')
  switch (cap) {
    case 'hat-crown':
      hat('M22 5h2v2h2v2h3V6h2V3h2v3h2v3h3V7h2V5h2v10H22z', gold, true)
      hat('M23 12h18v1H23z', cream)
      hat('M31 9h2v3h-2z', rose)
      break
    case 'hat-party': case 'hat-wizard':
      hat('M23 14v-3h3V8h2V5h2V2h4v3h2v3h2v3h2v3z', cap === 'hat-party' ? rose : plum, true)
      hat('M29 6h6v2h-6zm-3 5h13v2H26z', gold)
      hat(cap === 'hat-wizard' ? 'M19 13h25v3H19z' : 'M30 1h4v3h-4z', cap === 'hat-wizard' ? plum : cream, true)
      break
    case 'hat-cat-ears':
      hat('M19 14V4h3v2h3v3h2v3h10V9h2V6h3V4h3v10z', ink)
      hat('M21 8h2v2h2v2h-4zm22 0h-2v2h-2v2h4z', rose)
      break
    case 'hat-beret':
      hat('M19 10h3V8h6V6h7V4h2v2h5v2h3v5h-5v2H22v-2h-3z', rose, true)
      hat('M23 12h17v2H23z', ink)
      break
    case 'hat-helmet': case 'hat-programmer':
      hat('M20 15v-3h2V9h3V7h4V5h6v2h4v2h3v3h2v3z', cap === 'hat-helmet' ? gold : blue, true)
      hat(cap === 'hat-helmet' ? 'M30 6h3v7h-3zM20 13h24v2H20z' : 'M18 13h17v3H18z', cream)
      break
    case 'hat-santa': case 'hat-beanie': case 'hat-galaxy':
      hat('M21 14V9h3V6h4V4h9v2h4v4h2v4z', cap === 'hat-santa' ? rose : cap === 'hat-beanie' ? teal : plum, true)
      hat('M20 12h24v4H20z', cream, true)
      hat(cap === 'hat-galaxy' ? 'M31 6h2v2h2v1h-2v2h-2V9h-2V8h2zM37 9h2v2h-2z' : 'M30 1h5v4h-5z', gold)
  }

  const lens = outfit.get('glasses')
  const shapes = {
    'glasses-round': 'M-6 -3h2v-2h8v2h2v6H4v2h-8V3h-2z',
    'glasses-heart': 'M-6 -4h5v2h2v-2h5v6H4v2H2v2h-4V4h-2V2h-2z',
    'glasses-star': 'M-1 -6h2v3h2v1h4v2H5v2H3v4H1V4h-2v2h-2V2h-2V0h-2v-2h4v-1h2z',
    'glasses-pixel': 'M-7 -3H7v5H5v2H-4V2h-3z',
    'glasses-aviator': 'M-6 -4H6v5H4v3H1v2h-4V4h-2V2h-1z',
    'glasses-cosmos': 'M-6 -4H6v7H4v2h-8V3h-2z',
  }
  if (lens === 'glasses-monocle') {
    glasses('M33 24h2v-2h7v2h2v6h-2v2h-7v-2h-2zM44 29v7h2v3', 'none').setAttribute('stroke', gold)
  } else if (lens === 'glasses-vr') {
    glasses('M16 22h31v10H35v-2h-7v2H16z', ink, true)
    glasses('M19 24h25v4H19z', blue)
    glasses('M22 24h3v4h-3zm4 0h1v4h-1z', teal)
  } else if (Object.hasOwn(shapes, lens)) {
    glasses('M15 25h4v2h-4zm15 0h3v2h-3zm14 0h4v2h-4z', ink)
    for (const x of [24, 39]) {
      const tint = lens === 'glasses-heart' ? rose : lens === 'glasses-star' ? gold : lens === 'glasses-cosmos' ? plum : ink
      const path = glasses(shapes[lens], lens === 'glasses-round' ? 'none' : tint, true)
      path.setAttribute('transform', 'translate(' + x + ' 27)')
      if (lens !== 'glasses-round') glasses('M' + (x - 3) + ' 25h2v2h-2z', cream)
    }
  }

  switch (outfit.get('accessory')) {
    case 'acc-wings': case 'acc-dragon-wings':
      wings('M14 50H7v-3H4v-4H2V32h2v3h4v3h4v3h2zm36 0h7v-3h3v-4h2V32h-2v3h-4v3h-4v3h-2z', outfit.get('accessory') === 'acc-wings' ? cream : plum, true)
      wings('M4 39h3v3H4zm53 0h3v3h-3z', gold)
      break
    case 'acc-halo':
      pin('M20 2h24v1h3v2h-3v1H20V5h-3V3h3zm1 1v2h22V3z', gold).setAttribute('fill-rule', 'evenodd')
      break
    case 'acc-scarf-cape':
      wings('M19 38h26v3h7v3h4v4h4v5h2v5H2v-5h2v-5h4v-4h4v-3h7z', rose, true)
      break
    case 'acc-bell':
      pin('M11 41h3v-2h4v2h2v6h-3v2h-2v-2h-4z', gold, true)
      pin('M12 45h7v1h-7z', ink)
      break
    case 'acc-bow':
      pin('M42 12h3v2h4v-2h3v8h-3v-2h-4v2h-3z', rose, true)
      pin('M46 15h2v2h-2z', gold)
      break
    case 'acc-flower':
      pin('M45 11h4v3h3v4h-3v3h-4v-3h-3v-4h3z', rose, true)
      pin('M46 15h2v2h-2z', gold)
  }

  const scarf = outfit.get('scarf')
  root.dataset.collar = scarf || ''
  const band = root.querySelector('#pixelShortScarfFront')
  if (band) paintPixelScarf(band, scarf)
  if (scarf === 'scarf-bowtie') {
    collar('M23 43h4v1h8v-1h4v7h-4v-1h-8v1h-4z', rose, true)
    collar('M30 45h3v3h-3z', gold)
  } else if (scarf === 'scarf-tie') {
    collar('M28 44h7v2h-2v2h1v4h-2v1h-2v-1h-1v-4h1v-2h-2z', blue, true)
    collar('M30 45h3v1h-3z', gold)
  }
  const keyboard = outfit.get('keyboard')
  const palettes = {
    'kb-mechanical': [blue, cream], 'kb-retro': ['#d8ad84', '#805c52'],
    'kb-gaming': [ink, rose], 'kb-piano': [cream, ink],
    'kb-laptop': ['#9eaebb', '#475266'], 'kb-hologram': [plum, teal],
  }
  const [base, key] = palettes[keyboard] || ['#3b485d', '#617187']
  root.style.setProperty('--keyboard-case', base)
  root.style.setProperty('--keyboard-key', key)
  if (keyboard === 'kb-piano') for (let x = 10; x < 54; x += 4) keys('M' + x + ' 55h1v5h-1z', ink)
  if (keyboard === 'kb-gaming' || keyboard === 'kb-hologram') keys('M8 60h48v1H8z', key)
  const filters = {
    'color-orange': 'saturate(1.6)', 'color-black': 'grayscale(1) brightness(.52)',
    'color-gray': 'grayscale(1)', 'color-pink': 'hue-rotate(-46deg) saturate(.86)',
    'color-galaxy': 'hue-rotate(230deg)', 'color-calico': 'contrast(1.24) saturate(1.4)',
  }
  root.style.setProperty('--coat', filters[outfit.get('color')] || 'none')
  root.dataset.calico = String(outfit.get('color') === 'color-calico')
}
