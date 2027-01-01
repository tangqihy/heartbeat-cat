// Only edited slots are part of the save. Null means the item was removed.
const slotNames = { hat: '帽子', glasses: '眼镜', scarf: '围巾', accessory: '配饰', keyboard: '键盘', color: '毛色' }
const fitting = id => document.getElementById(id)
const petPicker = fitting('model')
const petNotice = fitting('modelStatus')
const undoSteps = []
let draft = new Map()
let pet = { appearance: 'golden', scarf: false }
let petDraft = {}
let customPreview
let compareOriginal = false
let savingLook = false
let loadingPet = true
let categoryFilter = ''
let loadFailed = false

function currentLook() {
  const slots = new Map(equipped.map(item => [item.slot, item]))
  for (const [slot, item] of draft) {
    if (item) slots.set(slot, item)
    else slots.delete(slot)
  }
  return [...slots.values()]
}

function editLook(change) {
  if (savingLook || compareOriginal) return
  undoSteps.push({ items: new Map(draft), pet: { ...petDraft } })
  change()
  refreshFitting()
}

function stageItem(slot, item) {
  editLook(() => {
    const original = equipped.find(entry => entry.slot === slot)
    if (original?.item_id === item?.item_id) draft.delete(slot)
    else draft.set(slot, item ? { ...item, slot } : null)
  })
}

function stagePet(key, value) {
  editLook(() => {
    if (value === pet[key] && !(value === 'custom' && customPreview)) delete petDraft[key]
    else petDraft[key] = value
  })
}

function renderSlots(look, disabled) {
  for (const button of fitting('wearSlots').children) {
    const slot = button.dataset.slot
    const item = look.find(entry => entry.slot === slot)
    button.disabled = disabled || loadFailed
    button.classList.toggle('worn', Boolean(item))
    button.innerHTML = item ? outfitIcon(item) : gameIcon(slot, 21)
    button.title = item ? '取下' + (item.name || slotNames[slot]) : '挑选' + slotNames[slot]
    button.setAttribute('aria-label', button.title)
  }
}

function refreshFitting(message = '') {
  const look = compareOriginal ? equipped : currentLook()
  const model = compareOriginal ? pet : { ...pet, ...petDraft }
  const count = draft.size + Object.keys(petDraft).length
  const locked = savingLook || compareOriginal
  petPicker.disabled = locked || loadingPet
  petPicker.value = model.appearance
  const classic = model.appearance === 'classic'
  const previewArt = !compareOriginal && petDraft.appearance === 'custom' && customPreview
  if (model.appearance === 'custom') applyCustomArt(previewArt || pet.custom)
  petPicker.querySelector('[value=custom]').hidden = !pet.custom && !customPreview
  setPixelAppearance(classic ? 'golden' : model.appearance)
  pixelStageWrapper.dataset.scarf = String(model.scarf)
  drawPixelOutfit(look)
  renderSlots(look, locked)
  const scarf = fitting('localScarf')
  const collar = look.some(i => i.slot === 'scarf')
  scarf.hidden = classic
  scarf.disabled = petPicker.disabled || collar
  scarf.textContent = collar ? '已搭配颈饰' : model.scarf ? '取下短围巾' : '戴上短围巾'
  scarf.setAttribute('aria-pressed', String(model.scarf && !collar))
  fitting('compare').disabled = !count || savingLook
  fitting('compare').setAttribute('aria-pressed', String(compareOriginal))
  fitting('compare').textContent = compareOriginal ? '继续试穿' : '看原装'
  fitting('undoLook').disabled = !undoSteps.length || locked
  fitting('resetLook').disabled = !count || locked
  fitting('saveLook').disabled = !count || locked || loadingPet || (draft.size > 0 && loadFailed)
  fitting('saveLook').textContent = savingLook ? '保存中…' : '保存搭配'
  fitting('lookLabel').textContent = compareOriginal ? '原搭配' : count ? '试穿中 · ' + count + ' 处' : '✓ 已穿戴'
  fitting('lookLabel').classList.toggle('changed', !!count && !compareOriginal)
  fitting('lookStatus').textContent = message || (compareOriginal ? '正在查看原搭配' :
    count ? '有 ' + count + ' 处变化待保存' : '点选物品试穿')
  fitting('lookHint').textContent = classic ? '经典猫咪使用金渐层试穿预览。' :
    loadFailed ? '衣柜离线，仍可单独保存品种和短围巾。' : '保存后，桌宠和挂件一起更新。'
  for (const card of document.querySelectorAll('#content [data-item-id]')) {
    const selected = look.some(i => i.item_id === card.dataset.itemId)
    const trial = selected && !compareOriginal && draft.has(card.dataset.category)
    card.disabled = locked
    card.setAttribute('aria-pressed', String(selected))
    card.classList.toggle('equipped', selected)
    card.classList.toggle('trial', trial)
    card.querySelector('.wear-state').textContent = selected ? trial ? '试穿' : '✓' : ''
  }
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
  fitting('itemCount').textContent = visible + ' 件'
  fitting('noMatches').hidden = visible > 0 || !inventory.length
  for (const button of fitting('filters').children) {
    button.setAttribute('aria-pressed', String(button.dataset.slot === categoryFilter))
  }
}

function renderFitting() {
  const visible = currentTab === 'inventory' || currentTab === 'equipped'
  fitting('dressing').hidden = fitting('fitFooter').hidden = !visible
  fitting('closet').classList.toggle('fitting', visible)
  fitting('findItems').hidden = currentTab !== 'inventory'
  fitting('craftSection').hidden = currentTab !== 'inventory' || fitting('openCraft').getAttribute('aria-expanded') !== 'true'
  fitting('craftMode').hidden = manualTargetSlot === null || currentTab !== 'inventory'
  if (!visible) return
  refreshFitting()
  if (currentTab === 'inventory') filterInventory()
}

function selectCategory(slot) {
  categoryFilter = slot
  fitting('itemSearch').value = ''
  currentTab = 'inventory'
  manualTargetSlot = null
  renderTabs()
  render()
  document.querySelector('.shelf').scrollTop = 0
}

for (const [slot, name] of Object.entries({ '': '全部', ...slotNames })) {
  const button = document.createElement('button')
  button.textContent = name
  button.dataset.slot = slot
  button.onclick = () => { categoryFilter = slot; filterInventory() }
  fitting('filters').append(button)
  if (!slot) continue
  const worn = document.createElement('button')
  worn.dataset.slot = slot
  worn.onclick = () => worn.classList.contains('worn') ? stageItem(slot, null) : selectCategory(slot)
  fitting('wearSlots').append(worn)
}
fitting('itemSearch').oninput = filterInventory
fitting('openCraft').onclick = () => {
  const open = fitting('craftSection').hidden
  fitting('openCraft').setAttribute('aria-expanded', String(open))
  if (!open) manualTargetSlot = null
  renderFitting()
  document.querySelector('.shelf').scrollTop = 0
}
fitting('stopCraft').onclick = () => { manualTargetSlot = null; render() }
fitting('compare').onclick = () => { compareOriginal = !compareOriginal; refreshFitting() }
fitting('undoLook').onclick = () => {
  const step = undoSteps.pop()
  draft = step.items
  petDraft = step.pet
  refreshFitting('已撤销上一步')
}
function clearDraft() {
  draft.clear()
  petDraft = {}
  customPreview = undefined
  undoSteps.length = 0
  compareOriginal = false
}
fitting('resetLook').onclick = () => {
  clearDraft()
  refreshFitting('已恢复原搭配')
}
fitting('saveLook').onclick = async () => {
  const changes = [...draft].map(([slot, item]) => ({ slot, item_id: item?.item_id ?? null }))
  savingLook = true
  refreshFitting()
  let message
  try {
    const newArt = petDraft.appearance === 'custom' && !!customPreview
    const result = await api.saveOutfit(profile?.user?.id, changes, { ...petDraft, newArt })
    if (!result?.ok) throw new Error()
    if (result.equipped) equipped = result.equipped
    if (newArt) pet.custom = customPreview
    Object.assign(pet, petDraft)
    clearDraft()
    const worn = new Set(equipped.map(item => item.item_id))
    craftSlots = craftSlots.map(id => worn.has(id) ? null : id)
    message = '✓ 已保存搭配'
    animatePixelClick()
  } catch (error) {
    message = error.message.includes('404') ? '请升级服务端后再保存。' :
      error.message.includes('409') ? '物品已变化，请重新打开衣柜。' : '保存未确认，试穿已保留，可重试。'
  } finally {
    savingLook = false
    refreshFitting(message)
  }
}

async function loadPet(create = false) {
  loadingPet = true
  petNotice.textContent = ''
  refreshFitting()
  try {
    if (create) {
      const art = await api.createCustomPet()
      if (art) {
        customPreview = art
        stagePet('appearance', 'custom')
      }
      petNotice.textContent = ''
    } else {
      pet = await api.wardrobePet()
      if (pet.appearance === 'custom' && !pet.custom) pet.appearance = 'golden'
    }
  } catch (error) {
    petNotice.textContent = error.message.replace(/^Error invoking remote method '[^']+': Error: /, '')
  } finally {
    loadingPet = false
    refreshFitting()
  }
}
petPicker.onchange = () => {
  petNotice.textContent = ''
  if (petPicker.value === 'create') void loadPet(true)
  else stagePet('appearance', petPicker.value)
}
fitting('localScarf').onclick = () => stagePet('scarf', pixelStageWrapper.dataset.scarf !== 'true')
api.onCustomPetProgress(message => { petNotice.textContent = message })
api.onCatAppearance(() => { if (!savingLook) void loadPet() })
api.onEquipUpdate(items => {
  equipped = items
  if (!savingLook) refreshFitting()
})
const theme = fitting('theme')
function setTheme(dark) {
  const mode = dark ? 'dark' : 'light'
  document.documentElement.dataset.theme = mode
  document.documentElement.style.colorScheme = mode
  theme.textContent = dark ? '日间配色' : '夜间配色'
  theme.setAttribute('aria-pressed', String(dark))
}
setTheme(localStorage.getItem('wardrobe-theme') === 'dark')
theme.onclick = () => {
  setTheme(document.documentElement.style.colorScheme === 'light')
  localStorage.setItem('wardrobe-theme', document.documentElement.style.colorScheme)
}
fitting('desktop').onclick = () => api.viewDesktop()
pixelStageWrapper.onclick = animatePixelPet
pixelStageWrapper.title = '轻点抚摸'
fitting('poses').onclick = event => {
  const pose = event.target.dataset.pose
  if (!pose) return
  previewPixelPose(pose, () => !document.hidden && !fitting('dressing').hidden)
  for (const button of fitting('poses').children) button.setAttribute('aria-pressed', String(button.dataset.pose === pose))
}
void loadPet()
