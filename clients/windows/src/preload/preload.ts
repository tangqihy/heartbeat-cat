import { contextBridge, ipcRenderer } from 'electron'

// Native draggable regions swallow secondary clicks. Capture just the primary pointer.
window.addEventListener('DOMContentLoaded', () => {
  const row = document.getElementById('catsRow')
  if (!row) return
  let press: { id: number; x: number; y: number; dragging: boolean; pet: boolean } | undefined
  let pendingMove: number | undefined
  row.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || event.ctrlKey) return
    press = { id: event.pointerId, x: event.screenX, y: event.screenY, dragging: false,
      pet: event.target instanceof Element && !!event.target.closest('#catWrapper') }
    row.setPointerCapture(event.pointerId)
    ipcRenderer.send('cat:drag', 'start')
  })
  row.addEventListener('pointermove', event => {
    if (!press || event.pointerId !== press.id || !(event.buttons & 1)) return
    if (Math.hypot(event.screenX - press.x, event.screenY - press.y) >= 5) press.dragging = true
    if (press.dragging && pendingMove === undefined) {
      pendingMove = requestAnimationFrame(() => {
        pendingMove = undefined
        if (press?.dragging) ipcRenderer.send('cat:drag', 'move')
      })
    }
  })
  row.addEventListener('pointerup', event => {
    if (!press || event.pointerId !== press.id) return
    if (press.pet && !press.dragging && event.button === 0 && !event.ctrlKey &&
        Math.hypot(event.screenX - press.x, event.screenY - press.y) < 5) {
      row.dispatchEvent(new Event('pet-stroke'))
    }
    press = undefined
  })
  row.addEventListener('lostpointercapture', () => {
    if (pendingMove !== undefined) {
      cancelAnimationFrame(pendingMove)
      pendingMove = undefined
      ipcRenderer.send('cat:drag', 'move')
    }
    press = undefined
    ipcRenderer.send('cat:drag', 'end')
  })
  row.addEventListener('dragstart', event => event.preventDefault())
})

ipcRenderer.on('cat:only', (_, enabled: boolean, clickThrough: boolean) => {
  document.documentElement.classList.toggle('cat-only', enabled)
  document.documentElement.classList.toggle('click-through', !!clickThrough)
})

contextBridge.exposeInMainWorld('heartbeatAPI', {
  checkInputPermissions: () => ipcRenderer.invoke('check-input-permissions'),
  openInputPermission: () => ipcRenderer.invoke('check-input-permissions', 'input'),
  openTitlePermission: () => ipcRenderer.invoke('check-input-permissions', 'title'),
  checkSetup: (values: Record<string, string>) => ipcRenderer.invoke('check-setup', values),
  appVersion: (copy = false) => ipcRenderer.invoke('setup-version', copy),
  setupDiagnostics: () => ipcRenderer.invoke('setup-diagnostics'),
  copyDiagnostics: () => ipcRenderer.invoke('setup-copy-diagnostics'),
  openSetupDashboard: () => ipcRenderer.invoke('setup-open-dashboard'),
  developerMode: (enabled?: boolean) => ipcRenderer.invoke('developer-mode', enabled),
  onGiftReceived: (cb: (gift: unknown) => void) => {
    ipcRenderer.on('outing:received', (_,gift) => cb(gift))
  },
  openAgents: (ref?:string) => ipcRenderer.invoke('agents:open',ref),
  onAgentBadge: (cb:(state:unknown)=>void) => {ipcRenderer.on('agents:badge',(_,s)=>cb(s))},
  previewOuting: () => ipcRenderer.invoke('outing:preview'),
  onOutingAway: (cb: (away:boolean) => void) => {
    ipcRenderer.on('outing:away', (_,away) => cb(away))
  },
  openPetStudio: () => ipcRenderer.invoke('studio:open'),
  onStudioPreview: (callback: (json: string | null) => void) => {
    ipcRenderer.on('studio:preview', (_event, json) => callback(json))
  },
  openDeveloperTools: () => ipcRenderer.invoke('open-developer-tools'),
  onDeveloperMode: (callback: (enabled: boolean) => void) => {
    ipcRenderer.on('developer-mode-updated', (_event, enabled) => callback(enabled))
  },
  openReplay: () => ipcRenderer.send('replay:open'),
  setLanguage: (lang: string) => ipcRenderer.invoke('set-language', lang),
  getConfig:  ()                              => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg: Record<string, unknown>)  => ipcRenderer.invoke('save-config', cfg),

  onInputEvent: (cb: (data: { type: 'keyboard' | 'mouse'; counted: boolean; total: number }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { type: 'keyboard' | 'mouse'; counted: boolean; total: number }) => cb(data)
    ipcRenderer.on('input-event', handler)
    return () => ipcRenderer.removeListener('input-event', handler)
  },

  catAppearance: (appearance?: string) => ipcRenderer.invoke('cat-appearance', appearance),
  onCatAppearance: (callback: (appearance: string) => void) => {
    ipcRenderer.on('cat-appearance-updated', (_event, appearance) => callback(appearance))
  },
  catArt: () => ipcRenderer.invoke('cat-art'),
  createCustomPet: (source: 'photo' | 'png') => ipcRenderer.invoke('create-custom-pet', source),
  onCustomPetProgress: (callback: (status: string) => void) => {
    ipcRenderer.on('custom-pet-progress', (_event, status) => callback(status))
  },
  openWardrobe: (giftId?: string) => ipcRenderer.send('wardrobe-open', giftId),
  onTryGift: (cb: (id: string) => void) => { ipcRenderer.on('wardrobe-try', (_, id) => cb(id)) },
  viewDesktop: () => ipcRenderer.send('wardrobe-desktop'),
  onCatFeedback: (callback: (message: unknown) => void) => {
    ipcRenderer.on('cat:feedback', (_event, message) => callback(message))
  },
  onCatFocus: (callback: (run: unknown) => void) => {
    ipcRenderer.on('cat:focus-state', (_event, run) => callback(run))
  },
  wardrobePet: () => ipcRenderer.invoke('wardrobe-pet'),
  saveOutfit: (userId: string, changes: Array<{ slot: string; item_id: string | null }>, pet: { appearance?: string; scarf?: boolean; newArt?: boolean; faceCode?: string }) =>
    ipcRenderer.invoke('wardrobe-save', userId, changes, pet),
  onCatRest: (callback: (resting: boolean) => void) => {
    ipcRenderer.on('cat:rest-state', (_event, resting) => callback(resting))
  },

  // Bongo Cat gamification
  bongoRegister:   (deviceId: string, displayName: string) => ipcRenderer.invoke('bongo-register', deviceId, displayName),
  bongoGetEnergy:  ()                                      => ipcRenderer.invoke('bongo-get-energy'),
  bongoOpenBox:    ()                                      => ipcRenderer.invoke('bongo-open-box'),
  bongoGetCatalog: ()                                      => ipcRenderer.invoke('bongo-get-catalog'),
  bongoGetInventory: ()                                    => ipcRenderer.invoke('bongo-get-inventory'),
  bongoEquipItem:  (slot: string, itemId?: string)         => ipcRenderer.invoke('bongo-equip-item', slot, itemId),
  bongoGetProfile: ()                                      => ipcRenderer.invoke('bongo-get-profile'),
  bongoCraft:      (items: Array<{ item_id: string; count: number }>, catalyst?: { resource_type: string; amount: number }) => ipcRenderer.invoke('bongo-craft', items, catalyst),

  bongoGetItemSvg: (svgRef: string)                     => ipcRenderer.invoke('bongo-get-item-svg', svgRef),

  // Friends
  bongoAddFriend:     (friendCode: string)               => ipcRenderer.invoke('bongo-add-friend', friendCode),
  bongoGetFriends:    ()                                 => ipcRenderer.invoke('bongo-get-friends'),
  bongoRemoveFriend:  (friendId: string)                 => ipcRenderer.invoke('bongo-remove-friend', friendId),
  bongoGetFriendProfile: (friendId: string)              => ipcRenderer.invoke('bongo-get-friend-profile', friendId),

  onEnergyUpdate: (cb: (data: {
    energy: number; available_boxes: number; progress: number; energy_per_box: number
    energy_boxes: number; open_allowance: number; next_open_in: number; allowance_interval: number
  }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: {
      energy: number; available_boxes: number; progress: number; energy_per_box: number
      energy_boxes: number; open_allowance: number; next_open_in: number; allowance_interval: number
    }) => cb(data)
    ipcRenderer.on('energy-update', handler)
    return () => ipcRenderer.removeListener('energy-update', handler)
  },

  onBoxReady: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('box-ready', handler)
    return () => ipcRenderer.removeListener('box-ready', handler)
  },

  onEquipUpdate: (cb: (equipped: Array<{ slot: string; item_id: string; svg_ref?: string }>) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data)
    ipcRenderer.on('equip-update', handler)
    return () => ipcRenderer.removeListener('equip-update', handler)
  },

  bongoGetDailyInput: () => ipcRenderer.invoke('bongo-get-daily-input'),

  onSessionInput: (cb: (data: { keyboard: number; mouse: number }) => void) => {
    ipcRenderer.on('session-input', (_, data) => cb(data))
  },

  onWsMessage: (cb: (msg: Record<string, unknown>) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: Record<string, unknown>) => cb(data)
    ipcRenderer.on('ws-message', handler)
    return () => ipcRenderer.removeListener('ws-message', handler)
  },

  // Achievements
  bongoGetAchievementCatalog: () => ipcRenderer.invoke('bongo-get-achievement-catalog'),
  bongoGetAchievements: () => ipcRenderer.invoke('bongo-get-achievements'),
  bongoGetAchievementProgress: () => ipcRenderer.invoke('bongo-get-achievement-progress'),

  // Leaderboard
  bongoGetLeaderboardDaily: (date?: string) => ipcRenderer.invoke('bongo-get-leaderboard-daily', date),
  bongoGetLeaderboardWeekly: () => ipcRenderer.invoke('bongo-get-leaderboard-weekly'),

  // Interactions
  bongoSendInteraction: (toUser: string, type: string, itemId?: string) => ipcRenderer.invoke('bongo-send-interaction', toUser, type, itemId),

  onAchievementUnlocked: (cb: (data: { achievement: { id: string; name: string; icon: string; pixel_icon?: string; reward_energy: number } }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { achievement: { id: string; name: string; icon: string; pixel_icon?: string; reward_energy: number } }) => cb(data)
    ipcRenderer.on('achievement-unlocked', handler)
    return () => ipcRenderer.removeListener('achievement-unlocked', handler)
  },

  onInteraction: (cb: (data: { interaction_type: string; from_name: string; item_id: string | null }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { interaction_type: string; from_name: string; item_id: string | null }) => cb(data)
    ipcRenderer.on('interaction-received', handler)
    return () => ipcRenderer.removeListener('interaction-received', handler)
  },

  // RPG: Level & Skills
  bongoGetLevel: () => ipcRenderer.invoke('bongo-get-level'),
  bongoGetSkillTree: () => ipcRenderer.invoke('bongo-get-skill-tree'),
  bongoGetSkills: () => ipcRenderer.invoke('bongo-get-skills'),
  bongoUpgradeSkill: (skillId: string) => ipcRenderer.invoke('bongo-upgrade-skill', skillId),

  // RPG: Quests
  bongoGetActiveQuests: () => ipcRenderer.invoke('bongo-get-active-quests'),
  bongoClaimQuestReward: (questId: number) => ipcRenderer.invoke('bongo-claim-quest-reward', questId),

  // RPG: Quest Shop
  bongoGetQuestShop: () => ipcRenderer.invoke('bongo-get-quest-shop'),
  bongoBuyShopItem: (shopItemId: string) => ipcRenderer.invoke('bongo-buy-shop-item', shopItemId),
  bongoGetTokens: () => ipcRenderer.invoke('bongo-get-tokens'),

  onLevelUp: (cb: (data: { new_level: number; skill_points_gained: number }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { new_level: number; skill_points_gained: number }) => cb(data)
    ipcRenderer.on('level-up', handler)
    return () => ipcRenderer.removeListener('level-up', handler)
  },

  onLevelUpdate: (cb: (data: { level: number; experience: number; xp_to_next: number; xp_progress_pct: number; skill_points: number }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { level: number; experience: number; xp_to_next: number; xp_progress_pct: number; skill_points: number }) => cb(data)
    ipcRenderer.on('level-update', handler)
    return () => ipcRenderer.removeListener('level-update', handler)
  },

  // Resources & Roadmap
  bongoGetResources: () => ipcRenderer.invoke('bongo-get-resources'),
  bongoGetIntensity: () => ipcRenderer.invoke('bongo-get-intensity'),
  bongoGetRoadmap: (count?: number) => ipcRenderer.invoke('bongo-get-roadmap', count),
  bongoGetCatalystConfig: () => ipcRenderer.invoke('bongo-get-catalyst-config'),
  bongoGetUnlockConfig: () => ipcRenderer.invoke('bongo-get-unlock-config'),

  onResourceUpdate: (cb: (data: Record<string, number>) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: Record<string, number>) => cb(data)
    ipcRenderer.on('resource-update', handler)
    return () => ipcRenderer.removeListener('resource-update', handler)
  },
})

ipcRenderer.on('outing:measure', () => {
  const mount = document.getElementById('catWrapper')
  const rect = mount?.querySelector('#pixelCat')?.getBoundingClientRect()
  ipcRenderer.send('outing:anchor', rect && !mount?.dataset.trial ? {
    x:rect.x+rect.width/2, y:rect.y+rect.height*57/64, size:rect.width,
    scarf: mount?.dataset.scarf === 'true',
  } : null)
})

contextBridge.exposeInMainWorld('onCatLanguage', (apply: (lang: string) => void) => {
  ipcRenderer.on('cat-language', (_, lang) => apply(lang))
})
