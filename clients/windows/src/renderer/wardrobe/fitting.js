// Only edited slots are part of the save. Null means the item was removed.
const slotNames = { hat: '[[wardrobe.hats]]', glasses: '[[wardrobe.glasses]]', scarf: '[[wardrobe.scarves]]', accessory: '[[wardrobe.extras]]', keyboard: '[[common.keyboard]]', color: '[[wardrobe.coat]]' }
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
    if (key === 'appearance' && value !== 'studio') delete petDraft.faceCode
    if (value === pet[key] && !(value === 'custom' && customPreview) && !(value === 'studio' && petDraft.faceCode)) delete petDraft[key]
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
    button.title = item ? catI18n.msg('wardrobe.removeItem', { item: catI18n.item(item) || slotNames[slot] }) : catI18n.msg('wardrobe.chooseItem', { slot: slotNames[slot] })
    button.setAttribute('aria-label', button.title)
  }
}

function refreshFitting(message = '') {
  const look = compareOriginal ? equipped : currentLook()
  const model = compareOriginal ? pet : { ...pet, ...petDraft }
  const count = draft.size + Number('scarf' in petDraft) + Number('appearance' in petDraft)
  const locked = savingLook || compareOriginal
  petPicker.disabled = locked || loadingPet
  petPicker.value = model.appearance
  fitting('photoModel').disabled = petPicker.disabled || !pet.photoService
  fitting('photoModel').textContent = pet.photoService ? '[[wardrobe.generatePhoto]]' : '[[wardrobe.photoUnavailable]]'
  fitting('photoModel').title = pet.photoService ? '[[wardrobe.uploadPhotoForHeartbeatCatAi]]' : '[[wardrobe.photoServiceUnavailableTryFreeStudio]]'
  petPicker.querySelector('[value=create]').hidden = !pet.photoService
  fitting('faceEditor').disabled = petPicker.disabled
  petPicker.querySelector('[value=studio]').hidden = !model.faceCode
  const classic = model.appearance === 'classic'
  const previewArt = !compareOriginal && petDraft.appearance === 'custom' && customPreview
  if (model.appearance === 'custom') applyCustomArt(previewArt || pet.custom)
  petPicker.querySelector('[value=custom]').hidden = !pet.custom && !customPreview
  setPixelAppearance(classic ? 'golden' : model.appearance, model.faceCode)
  pixelStageWrapper.dataset.scarf = String(model.scarf)
  drawPixelOutfit(look)
  renderSlots(look, locked)
  const scarf = fitting('localScarf')
  const collar = look.some(i => i.slot === 'scarf')
  scarf.hidden = classic
  scarf.disabled = petPicker.disabled || collar
  scarf.textContent = collar ? '[[wardrobe.neckFull]]' : model.scarf ? '[[wardrobe.scarfOff]]' : '[[wardrobe.scarfOn]]'
  scarf.setAttribute('aria-pressed', String(model.scarf && !collar))
  fitting('compare').disabled = !count || savingLook
  fitting('compare').setAttribute('aria-pressed', String(compareOriginal))
  fitting('compare').textContent = compareOriginal ? '[[wardrobe.resume]]' : '[[wardrobe.compare]]'
  fitting('undoLook').disabled = !undoSteps.length || locked
  fitting('resetLook').disabled = !count || locked
  fitting('saveLook').disabled = !count || locked || loadingPet || (draft.size > 0 && loadFailed)
  fitting('saveLook').textContent = savingLook ? '[[wardrobe.saving]]' : '[[wardrobe.saveLook]]'
  fitting('lookLabel').textContent = compareOriginal ? '[[wardrobe.original]]' : count ? catI18n.msg('wardrobe.tryingCount', { count }) : '[[wardrobe.worn]]'
  fitting('lookLabel').classList.toggle('changed', !!count && !compareOriginal)
  fitting('lookStatus').textContent = message || (compareOriginal ? '[[wardrobe.originalLook]]' :
    count ? catI18n.msg('wardrobe.unsavedCount', { count }) : '[[wardrobe.pickItemTryOn]]')
  fitting('lookHint').textContent = classic ? '[[wardrobe.classicUsesGoldenShadedForPreviews]]' :
    loadFailed ? '[[wardrobe.offlineYouCanStillSaveDesigns]]' : '[[wardrobe.savingUpdatesCatWidget]]'
  for (const card of document.querySelectorAll('#content [data-item-id]')) {
    const selected = look.some(i => i.item_id === card.dataset.itemId)
    const trial = selected && !compareOriginal && draft.has(card.dataset.category)
    card.disabled = locked
    card.setAttribute('aria-pressed', String(selected))
    card.classList.toggle('equipped', selected)
    card.classList.toggle('trial', trial)
    card.querySelector('.wear-state').textContent = selected ? trial ? '[[wardrobe.tryOn]]' : '✓' : ''
  }
  if (!loadFailed && currentTab === 'equipped') renderEquipped(fitting('content'))
  if (currentTab === 'inventory') renderCraftSlots()
}

window.addEventListener('cat-locale-changed', () => {
  if (currentTab === 'inventory') filterInventory()
})

function filterInventory() {
  const query = fitting('itemSearch').value.trim().toLowerCase()
  let visible = 0
  for (const card of document.querySelectorAll('#content [data-item-id]')) {
    card.hidden = Boolean(categoryFilter && card.dataset.category !== categoryFilter) ||
      !catI18n.t(card.querySelector('.item-name').textContent).toLowerCase().includes(query)
    if (!card.hidden) visible++
  }
  fitting('itemCount').textContent = catI18n.msg('wardrobe.itemCount', { count: visible })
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

for (const [slot, name] of Object.entries({ '': '[[common.all]]', ...slotNames })) {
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
  refreshFitting('[[wardrobe.undone]]')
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
  refreshFitting('[[wardrobe.originalLookRestored]]')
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
    message = '[[wardrobe.lookSaved]]'
    animatePixelClick()
  } catch (error) {
    message = error.message.includes('404') ? '[[wardrobe.updateServerBeforeSaving]]' :
      error.message.includes('409') ? '[[wardrobe.itemsChangedReopenWardrobe]]' : '[[wardrobe.saveUnconfirmedPreviewIsSafeTry]]'
  } finally {
    savingLook = false
    refreshFitting(message)
  }
}

async function loadPet(source) {
  loadingPet = true
  petNotice.textContent = ''
  refreshFitting()
  try {
    if (source) {
      const art = await api.createCustomPet(source)
      if (art) {
        customPreview = art
        stagePet('appearance', 'custom')
      }
      petNotice.textContent = art ? '[[wardrobe.previewOnlySaveReplaceCustomCat]]' : ''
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
const faceDialog = fitting('faceDialog')
fitting('photoModel').onclick = () => loadPet('photo')
fitting('faceEditor').onclick = openFaceEditor
function openFaceEditor() {
  const model = {...pet,...petDraft}
  const breed = Math.max(0, FaceCode.breeds.indexOf(model.appearance))
  const code = model.appearance === 'studio' ? model.faceCode : FaceCode.encode(FaceCode.initial(breed))
  const frame = document.createElement('iframe')
  frame.title = '[[wardrobe.heartbeatCatStudio]]'
  frame.src = '../cat-studio/index.html?edit=' + encodeURIComponent(code) + '&resume=1&lang=' + document.documentElement.lang
  faceDialog.replaceChildren(frame)
  faceDialog.showModal()
}
faceDialog.onclose = () => faceDialog.replaceChildren()
window.addEventListener('message',event=>{
  if (!faceDialog.open || event.source !== faceDialog.firstElementChild?.contentWindow) return
  if (event.data?.type === 'studio-close') faceDialog.close()
  if (event.data?.type !== 'studio-wear') return
  const code = FaceCode.encode(FaceCode.decode(event.data.code))
  faceDialog.close()
  if (code === pet.faceCode && pet.appearance === 'studio' && !petDraft.appearance) return
  editLook(() => {
    petDraft.appearance = 'studio'
    petDraft.faceCode = code
  })
  refreshFitting('[[wardrobe.saveLookUseDesignOnDesktop]]')
})
petPicker.onchange = () => {
  petNotice.textContent = ''
  if (petPicker.value === 'create') void loadPet('photo')
  else if (petPicker.value === 'art') void loadPet('png')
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
  theme.textContent = dark ? '[[wardrobe.day]]' : '[[wardrobe.night]]'
  theme.setAttribute('aria-pressed', String(dark))
}
setTheme(localStorage.getItem('wardrobe-theme') === 'dark')
theme.onclick = () => {
  setTheme(document.documentElement.style.colorScheme === 'light')
  localStorage.setItem('wardrobe-theme', document.documentElement.style.colorScheme)
}
fitting('desktop').onclick = () => api.viewDesktop()
pixelStageWrapper.onclick = animatePixelPet
pixelStageWrapper.title = '[[wardrobe.clickPet]]'
fitting('poses').onclick = event => {
  const pose = event.target.dataset.pose
  if (!pose) return
  previewPixelPose(pose, () => !document.hidden && !fitting('dressing').hidden)
  for (const button of fitting('poses').children) button.setAttribute('aria-pressed', String(button.dataset.pose === pose))
}
void loadPet()
