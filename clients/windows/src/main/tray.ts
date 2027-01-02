import { t } from './language'
import { versionLabel } from './version'
import { app, Tray, Menu, nativeImage } from 'electron'
import { getConfig, scaleOptions, catScaleOptions, type FloatingSettings } from './config-store'
import path from 'path'

export interface TrayCallbacks {
  onAgents: () => void
  onOuting: () => void
  onLayout: (patch: Partial<FloatingSettings>) => void
  onSettings:       () => void
  onToggleBongoCat: () => void
  onToggleActivity: () => void
  onReplay: () => void
  onPrivacy: () => void
  onGoal: () => void
  onWardrobe:       () => void
  onFriends:        () => void
  onQuit:           () => void
}

let tray: Tray | null = null

function createHeartIcon(): Electron.NativeImage {
  const s = 16
  const buf = Buffer.alloc(s * s * 4, 0)
  const pattern = [
    '..##..##..',
    '.########.',
    '##########',
    '##########',
    '.########.',
    '..######..',
    '...####...',
    '....##....',
  ]
  const ox = 3, oy = 4
  const isMac = process.platform === 'darwin'
  for (let r = 0; r < pattern.length; r++) {
    for (let c = 0; c < pattern[r].length; c++) {
      if (pattern[r][c] === '#') {
        const i = ((oy + r) * s + (ox + c)) * 4
        if (isMac) {
          buf[i] = 0x00; buf[i + 1] = 0x00; buf[i + 2] = 0x00; buf[i + 3] = 0xff
        } else {
          buf[i] = 0x55; buf[i + 1] = 0x4b; buf[i + 2] = 0xff; buf[i + 3] = 0xff
        }
      }
    }
  }
  const img = nativeImage.createFromBitmap(buf, { width: s, height: s })
  if (isMac) img.setTemplateImage(true)
  return img
}

export function createTray(cb: TrayCallbacks): Tray {
  const isMac = process.platform === 'darwin'
  const filename = isMac ? 'menu-bar.png' : 'tray.png'
  const branded = nativeImage.createFromPath(path.join(app.getAppPath(), 'src', 'renderer', 'branding', filename))
  const icon = branded.isEmpty() ? createHeartIcon() : isMac ? branded : branded.resize({ width: 16, height: 16 })
  if (isMac) icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip(t('app.fullName') + ' ' + versionLabel())

  const actions: TrayCallbacks = {
    ...cb,
    onLayout: patch => {
      cb.onLayout(patch)
      // The popup and tray are separate native menus. Refresh both sources of state.
      tray?.setContextMenu(buildTrayMenu(actions))
    },
  }
  quickActions = actions
  tray.setContextMenu(buildTrayMenu(actions))
  tray.on('double-click', cb.onSettings)

  return tray
}

let quickActions: TrayCallbacks | undefined

export function refreshTray() {
  if (!tray || !quickActions) return
  tray.setToolTip(t('app.fullName') + ' ' + versionLabel())
  tray.setContextMenu(buildTrayMenu(quickActions))
}

function layoutItems(cb: TrayCallbacks): Electron.MenuItemConstructorOptions[] {
  const layout = getConfig().floating
  const sizes = (key: 'catScale' | 'widgetScale') => (key === 'catScale' ? catScaleOptions : scaleOptions).map(value => ({
    type: 'radio' as const, label: value + '%', checked: layout[key] === value,
    click: () => cb.onLayout({ [key]: value }),
  }))
  return [
    { label: t('tray.catOnly'), type: 'checkbox', checked: layout.catOnly,
      click: item => cb.onLayout({ catOnly: item.checked }) },
    { label: t('tray.catSize'), submenu: sizes('catScale') },
    { label: t(process.platform === 'darwin' ? '[[tray.clickThroughDisableInMenuBar]]' : '[[tray.clickThroughDisableInTray]]'), type: 'checkbox', checked: layout.clickThrough,
      click: item => cb.onLayout({ clickThrough: item.checked }) },
    { type: 'separator' },
    { label: t('tray.toggleActivityWidget'), click: cb.onToggleActivity },
    { label: t('tray.widgetSize'), submenu: sizes('widgetScale') },
  ]
}

export function showCatMenu(window: Electron.BrowserWindow) {
  const cb = quickActions
  if (!cb || window.isDestroyed()) return
  Menu.buildFromTemplate([
    { label: versionLabel(), enabled: false },
    { type: 'separator' },
    { label: t('tray.previewOuting'), visible: getConfig().developerMode, click: cb.onOuting },
    ...layoutItems(cb),
    { type: 'separator' },
    { label: t('tray.aiTasksSetup'), click: cb.onAgents },
    { label: t('tray.wardrobe'), click: cb.onWardrobe },
    { label: t('tray.dailyFocusGoal'), click: cb.onGoal },
    { label: t('tray.dayReplay'), click: cb.onReplay },
    { label: t('tray.activityPrivacy'), click: cb.onPrivacy },
    { label: t('tray.openSettings'), click: cb.onSettings },
    { label: t('tray.hideDesktopCat'), click: cb.onToggleBongoCat },
    { type: 'separator' },
    { label: t('common.exit'), click: cb.onQuit },
  ]).popup({ window })
}

function buildTrayMenu(cb: TrayCallbacks) {
  return Menu.buildFromTemplate([
    { label: versionLabel(), enabled: false },
    { type: 'separator' },
    ...layoutItems(cb),
    { label: t('tray.toggleDesktopCat'), click: cb.onToggleBongoCat },
    { type: 'separator' },
    { label: t('tray.dailyFocusGoal'), click: cb.onGoal },
    { label: t('tray.dayReplay'), click: cb.onReplay },
    { label: t('tray.activityPrivacy'), click: cb.onPrivacy },
    { label: t('settings.title'),                click: cb.onSettings },
    { label: t('tray.aiTasksSetup'), click: cb.onAgents },
    { label: t('tray.wardrobe'),        click: cb.onWardrobe },
    ...(getConfig().managedLocal ? [] : [{ label: t('friends.friends'), click: cb.onFriends }]),
    { type: 'separator' },
    { label: t('common.exit'),                click: cb.onQuit },
  ])
}
