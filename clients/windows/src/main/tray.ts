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
  tray.setToolTip('猫盐 Heartbeat Cat ' + versionLabel())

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

function layoutItems(cb: TrayCallbacks): Electron.MenuItemConstructorOptions[] {
  const layout = getConfig().floating
  const sizes = (key: 'catScale' | 'widgetScale') => (key === 'catScale' ? catScaleOptions : scaleOptions).map(value => ({
    type: 'radio' as const, label: value + '%', checked: layout[key] === value,
    click: () => cb.onLayout({ [key]: value }),
  }))
  return [
    { label: '只显示猫咪', type: 'checkbox', checked: layout.catOnly,
      click: item => cb.onLayout({ catOnly: item.checked }) },
    { label: '猫咪大小', submenu: sizes('catScale') },
    { label: process.platform === 'darwin' ? '鼠标穿透（从菜单栏关闭）' : '鼠标穿透（从托盘关闭）', type: 'checkbox', checked: layout.clickThrough,
      click: item => cb.onLayout({ clickThrough: item.checked }) },
    { type: 'separator' },
    { label: '显示／隐藏活动挂件', click: cb.onToggleActivity },
    { label: '活动挂件大小', submenu: sizes('widgetScale') },
  ]
}

export function showCatMenu(window: Electron.BrowserWindow) {
  const cb = quickActions
  if (!cb || window.isDestroyed()) return
  Menu.buildFromTemplate([
    { label: versionLabel(), enabled: false },
    { type: 'separator' },
    { label: '立即出游（预览）', visible: getConfig().developerMode, click: cb.onOuting },
    ...layoutItems(cb),
    { type: 'separator' },
    { label: 'AI 任务与接入…', click: cb.onAgents },
    { label: '背包 / 衣柜', click: cb.onWardrobe },
    { label: '每日专注目标…', click: cb.onGoal },
    { label: '一日回看…', click: cb.onReplay },
    { label: '采集与隐私…', click: cb.onPrivacy },
    { label: '设置…', click: cb.onSettings },
    { label: '隐藏桌宠', click: cb.onToggleBongoCat },
    { type: 'separator' },
    { label: '退出', click: cb.onQuit },
  ]).popup({ window })
}

function buildTrayMenu(cb: TrayCallbacks) {
  return Menu.buildFromTemplate([
    { label: versionLabel(), enabled: false },
    { type: 'separator' },
    ...layoutItems(cb),
    { label: '显示／隐藏桌宠', click: cb.onToggleBongoCat },
    { type: 'separator' },
    { label: '每日专注目标…', click: cb.onGoal },
    { label: '一日回看…', click: cb.onReplay },
    { label: '采集与隐私…', click: cb.onPrivacy },
    { label: '设置',                click: cb.onSettings },
    { label: 'AI 任务与接入…', click: cb.onAgents },
    { label: '背包 / 衣柜',        click: cb.onWardrobe },
    ...(getConfig().managedLocal ? [] : [{ label: '好友', click: cb.onFriends }]),
    { type: 'separator' },
    { label: '退出',                click: cb.onQuit },
  ])
}
