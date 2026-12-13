// A draft contains only slots the user touched. Null explicitly removes a piece.
const slotNames = { hat: '帽子', glasses: '眼镜', scarf: '围巾', accessory: '配饰', color: '毛色', keyboard: '键盘' }
const draft = new Map()
const fitting = id => document.getElementById(id)
let compareOriginal = false
let savingLook = false
let categoryFilter = ''
let demoTimer
let loadFailed = false

function currentLook() {
  const slots = new Map(equipped.map(item => [item.slot, item]))
  for (const [slot, item] of draft) {
    if (item) slots.set(slot, item)
    else slots.delete(slot)
  }
  return [...slots.values()]
}

function stageItem(slot, item) {
  if (savingLook) return
  const original = equipped.find(entry => entry.slot === slot)
  if (original?.item_id === item?.item_id) draft.delete(slot)
  else draft.set(slot, item ? { ...item, slot } : null)
  compareOriginal = false
  fitting('lookStatus').textContent = ''
  refreshFitting()
}

function refreshFitting() {
  const look = currentLook()
  drawPixelOutfit(compareOriginal ? equipped : look)
  fitting('compare').disabled = !draft.size || savingLook
  fitting('compare').setAttribute('aria-pressed', String(compareOriginal))
  fitting('compare').textContent = compareOriginal ? '返回试穿' : '看原装'
  fitting('resetLook').disabled = !draft.size || savingLook
  fitting('saveLook').disabled = !draft.size || savingLook || loadFailed
  fitting('saveLook').textContent = savingLook ? '保存中…' : draft.size ? '保存搭配 · ' + draft.size : '保存搭配'
  fitting('lookLabel').textContent = compareOriginal ? '原装' : draft.size ? '试穿中' : '当前搭配'
  const scarf = fitting('localScarf')
  const worn = pixelStageWrapper.dataset.scarf === 'true'
  const collar = (compareOriginal ? equipped : look).some(i => i.slot === 'scarf')
  scarf.hidden = fitting('model').value === 'classic'
  scarf.disabled = fitting('model').disabled || collar || compareOriginal || equipped.some(i => i.slot === 'scarf')
  scarf.textContent = collar ? '已搭配颈饰' : worn ? '取下短围巾' : '戴上短围巾'
  scarf.setAttribute('aria-pressed', String(worn && !collar))
  const ids = new Set(look.map(i => i.item_id))
  document.querySelectorAll('#content [data-item-id]').forEach(card => {
    const selected = ids.has(card.dataset.itemId)
    card.setAttribute('aria-pressed', String(selected))
    card.classList.toggle('equipped', selected)
    const state = card.querySelector('.wear-state')
    if (state) state.textContent = selected ? draft.has(card.dataset.category) ? '试穿中' : '已穿戴' : ''
  })
  if (!loadFailed && currentTab === 'equipped') renderEquipped(fitting('content'))
  if (currentTab === 'inventory') renderCraftSlots()
}

function filterInventory() {
  const query = fitting('itemSearch').value.trim().toLowerCase()
  let visible = 0
  for (const card of document.querySelectorAll('#content [data-item-id]')) {
    card.hidden = Boolean(categoryFilter && card.dataset.category !== categoryFilter) ||
      !card.querySelector('.item-name').textContent.toLowerCase().includes(query)
    if (!card.hidden) visible++
  }
  fitting('noMatches').hidden = visible > 0 || !inventory.length
  for (const button of fitting('filters').children) {
    button.setAttribute('aria-pressed', String(button.dataset.slot === categoryFilter))
  }
}

function renderFitting() {
  const visible = currentTab === 'inventory' || currentTab === 'equipped'
  fitting('dressing').hidden = !visible
  fitting('closet').classList.toggle('fitting', visible)
  fitting('findItems').hidden = currentTab !== 'inventory'
  fitting('craftMode').hidden = manualTargetSlot === null || currentTab !== 'inventory'
  if (!visible) return
  refreshFitting()
  if (currentTab === 'inventory') filterInventory()
}

for (const [slot, name] of Object.entries({ '': '全部', ...slotNames })) {
  const button = document.createElement('button')
  button.textContent = name
  button.dataset.slot = slot
  button.onclick = () => { categoryFilter = slot; filterInventory() }
  fitting('filters').append(button)
}
fitting('itemSearch').oninput = filterInventory
fitting('stopCraft').onclick = () => { manualTargetSlot = null; render() }
fitting('compare').onclick = () => { compareOriginal = !compareOriginal; refreshFitting() }
fitting('resetLook').onclick = () => {
  draft.clear()
  compareOriginal = false
  fitting('lookStatus').textContent = '已撤销本次试穿'
  refreshFitting()
}
fitting('saveLook').onclick = async () => {
  if (savingLook || !draft.size || !profile?.user?.id) return
  const changes = [...draft].map(([slot, item]) => ({ slot, item_id: item?.item_id ?? null }))
  savingLook = true
  const status = fitting('lookStatus')
  status.textContent = ''
  refreshFitting()
  try {
    const result = await api.saveOutfit(profile.user.id, changes)
    if (!result?.ok || !Array.isArray(result.equipped)) throw new Error()
    equipped = result.equipped
    draft.clear()
    compareOriginal = false
    const worn = new Set(equipped.map(item => item.item_id))
    craftSlots = craftSlots.map(id => worn.has(id) ? null : id)
    status.textContent = '已保存到当前猫咪档案'
    animatePixelClick()
  } catch (error) {
    status.textContent = error.message.includes('404') ? '请升级服务端后再保存。' :
      error.message.includes('409') ? '物品已变化，请重新打开衣柜。' : '未确认保存结果，试穿已保留，可重试。'
  } finally {
    savingLook = false
    refreshFitting()
  }
}

const petPicker = fitting('model')
const petNotice = fitting('modelStatus')
function showModel(view) {
  if (!view) return
  applyCustomArt(view.custom)
  petPicker.querySelector('[value=custom]').hidden = !view.custom
  petPicker.value = view.appearance === 'custom' && !view.custom ? 'golden' : view.appearance
  pixelStageWrapper.dataset.appearance = petPicker.value === 'classic' ? 'golden' : petPicker.value
  pixelStageWrapper.dataset.scarf = String(view.scarf)
  petNotice.textContent = petPicker.value === 'classic' ? '经典猫咪使用金渐层试穿预览。' : ''
}
async function changeModel(action) {
  petPicker.disabled = true
  fitting('localScarf').disabled = true
  try {
    if (action) await action()
    showModel(await api.wardrobePet())
  } catch (error) {
    showModel(await api.wardrobePet().catch(() => null))
    petNotice.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '')
  } finally {
    petPicker.disabled = false
    refreshFitting()
  }
}
petPicker.onchange = () => changeModel(() => petPicker.value === 'create'
  ? api.createCustomPet() : api.catAppearance(petPicker.value))
fitting('localScarf').onclick = () => changeModel(() => api.pixelScarf(pixelStageWrapper.dataset.scarf !== 'true'))
api.onCustomPetProgress(message => { petNotice.textContent = message })
api.onCatAppearance(() => { if (!petPicker.disabled) void changeModel() })
fitting('poses').onclick = event => {
  const pose = event.target.dataset.pose
  if (!pose) return
  clearInterval(demoTimer)
  updatePetRest(pose === 'rest')
  for (const button of fitting('poses').children) button.setAttribute('aria-pressed', String(button.dataset.pose === pose))
  if (pose === 'type' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let left = true
    demoTimer = setInterval(() => {
      if (!document.hidden && !fitting('dressing').hidden) animatePixelTap((left = !left) ? 'left' : 'right')
    }, 290)
  }
}
void changeModel()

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
