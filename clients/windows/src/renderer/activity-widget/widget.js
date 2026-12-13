const api = window.activityWidget
const byId = id => document.getElementById(id)
const pin = byId('pin')
const chart = byId('hours')
const apps = byId('apps')
const empty = byId('empty')

const number = new Intl.NumberFormat('zh-CN')
const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
const colors = ['#cc7962', '#85a37e', '#c49763']

let lastSnapshot
let refreshTimer
let request = 0
let pinRevision = 0
let captureState

const hours = Array.from({ length: 24 }, (_, index) => {
  const element = document.createElement('div')
  const fill = document.createElement('span')
  element.className = 'hour'
  element.dataset.hour = String(index)
  element.append(fill)
  chart.append(element)
  return { element, fill }
})

let inspectedHour = null
let peakHour = 0
function inspectHour(hour) {
  inspectedHour = hour
  const index = hour ?? peakHour
  const text = hours[index].element.title
  hours.forEach(({ element }, i) => element.classList.toggle('inspecting', i === hour))
  byId('hour-detail').textContent = hour === null && !chart.dataset.hasUsage ? '' :
    (hour === null ? '高峰 ' : '') + text
  chart.setAttribute('aria-valuenow', String(index))
  chart.setAttribute('aria-valuetext', text)
}
chart.addEventListener('pointerover', event => {
  if (event.target.dataset.hour !== undefined) inspectHour(Number(event.target.dataset.hour))
})
chart.addEventListener('pointerleave', () => { if (document.activeElement !== chart) inspectHour(null) })
chart.addEventListener('blur', () => inspectHour(null))
chart.addEventListener('keydown', event => {
  const index = inspectedHour ?? peakHour
  const next = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: 23 }[event.key]
  if (typeof next !== 'number') return
  event.preventDefault()
  inspectHour(Math.max(0, Math.min(23, next)))
})

function timeParts(seconds) {
  if (seconds < 60) return [[seconds, '秒']]
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return [[minutes, '分钟']]
  if (minutes % 60 === 0) return [[minutes / 60, '小时']]
  return [[Math.floor(minutes / 60), '小时'], [minutes % 60, '分']]
}

function describeTime(seconds) {
  return timeParts(seconds).map(([value, unit]) => `${number.format(value)}${unit}`).join(' ')
}

function showHero(total) {
  const label = byId('duration')
  label.replaceChildren()
  if (total === undefined) {
    label.textContent = '—'
    return
  }

  for (const [value, unit] of timeParts(total)) {
    const suffix = document.createElement('small')
    suffix.textContent = unit
    label.append(number.format(value), suffix)
  }
}

function showPin(pinned) {
  pin.setAttribute('aria-pressed', String(pinned))
  pin.title = pinned ? '取消置顶' : '置顶挂件'
  pin.setAttribute('aria-label', pin.title)
  pin.disabled = false
}

function showStatus(status, text) {
  byId('status').dataset.state = status
  const compactLabel = byId('compact-sync')
  compactLabel.textContent = status === 'unauthorized' ? '密钥无效' : status === 'offline' ? '离线' : ''
  const label = byId('status-text')
  if (label.textContent !== text) label.textContent = text
}

function showActivity(snapshot, status = 'waiting') {
  const now = new Date()
  const localDate = snapshot ? new Date(snapshot.day * 1000) : now
  const values = snapshot?.hours ?? []
  const max = Math.max(3600, ...values)
  const currentHour = snapshot ? new Date(snapshot.observedAt * 1000).getHours() : now.getHours()
  byId('day').textContent = date.format(localDate)
  byId('device').textContent = snapshot?.device || '本机活动'
  byId('device').title = snapshot?.device || ''
  const hasUsage = snapshot?.total !== undefined
  showHero(snapshot?.total)
  byId('keyboard').textContent = hasUsage ? number.format(snapshot.keyboard) : '—'
  byId('mouse').textContent = hasUsage ? number.format(snapshot.mouse) : '—'

  for (const [hour, { element, fill }] of hours.entries()) {
    const seconds = values[hour] || 0
    element.classList.toggle('future', hour > currentHour && !seconds)
    element.classList.toggle('current', hour === currentHour)
    element.title = `${String(hour).padStart(2, '0')}:00 · ${hasUsage ? describeTime(seconds) : '暂无记录'}`
    fill.style.setProperty('--height', `${seconds ? Math.max(6, seconds * 100 / max) : 0}%`)
  }
  const peak = Math.max(0, ...values)
  chart.dataset.hasUsage = peak ? 'true' : ''
  peakHour = peak ? values.indexOf(peak) : currentHour
  inspectHour(inspectedHour)

  apps.replaceChildren()
  for (const [index, [name, seconds]] of (snapshot?.topApps ?? []).entries()) {
    const row = byId('app-template').content.firstElementChild.cloneNode(true)
    row.style.setProperty('--app-color', colors[index])
    row.style.setProperty('--share', `${seconds * 100 / snapshot.total}%`)
    row.querySelector('.app-name').textContent = name
    row.querySelector('.app-name').title = name
    row.querySelector('.app-time').textContent = describeTime(seconds)
    apps.append(row)
  }

  apps.hidden = !apps.childElementCount
  empty.hidden = !apps.hidden
  if (!empty.hidden) {
    const messages = {
      waiting: ['正在连接', '正在获取今天的使用记录。'],
      ready: ['今日还没有记录', '切换到任意应用，等待客户端送达两次心跳。'],
      offline: ['无法连接服务器', '确认服务已启动后，点击底部状态重试。'],
      unauthorized: ['需要更新 API Key', '从系统托盘打开设置，填写服务器密钥。'],
    }
    const [title, details] = messages[status]
    byId('empty-heading').textContent = title
    byId('empty-details').textContent = details
  }
}

async function refresh() {
  clearTimeout(refreshTimer)
  const id = ++request
  const startedPinRevision = pinRevision
  let view
  try {
    view = await api.getView()
  } catch {
    view = { status: 'offline' }
  }
  if (id !== request || !view) return
  if (startedPinRevision === pinRevision && typeof view.pinned === 'boolean') showPin(view.pinned)

  switch (view.status) {
    case 'ready':
      lastSnapshot = view
      showActivity(view, 'ready')
      showStatus('ready', '已同步')
      break
    case 'unauthorized':
      lastSnapshot = undefined
      showActivity(view, 'unauthorized')
      showStatus('unauthorized', '密钥无效')
      break
    case 'offline': {
      const sameDay = lastSnapshot && new Date(lastSnapshot.day * 1000).toDateString() === new Date().toDateString()
      showActivity(sameDay ? lastSnapshot : view.day ? view : undefined, 'offline')
      showStatus('offline', sameDay ? '离线 · 上次同步' : '离线 · 点击重试')
      break
    }
  }
  refreshTimer = setTimeout(refresh, 30_000)
}

pin.addEventListener('click', async () => {
  pinRevision++
  const pinned = pin.getAttribute('aria-pressed') === 'true'
  pin.disabled = true
  try {
    showPin(await api.setPin(!pinned) ?? pinned)
  } catch {
    showPin(pinned)
  }
})

const mode = byId('mode')
let compact = new URLSearchParams(location.search).get('compact') === 'true'

function showMode(next) {
  compact = next
  document.querySelector('.widget').classList.toggle('compact', next)
  mode.setAttribute('aria-pressed', String(next))
  mode.title = next ? '展开挂件' : '切换紧凑模式'
  mode.setAttribute('aria-label', mode.title)
  mode.querySelector('span').textContent = next ? '+' : '−'
}

function showCapture(state) {
  if (!state) return
  captureState = state
  const privacy = byId('privacy')
  const label = byId('capture-status')
  const descriptions = {
    tracking: state.activeApp ? '采集中 · ' + state.activeApp : '正在采集',
    paused: '隐私暂停',
    locked: '锁屏 · 暂停采集',
    suspended: '休眠 · 暂停采集',
    idle: '空闲 · 暂停采集',
    'no-foreground': '等待识别前台应用',
  }
  const text = state.status === 'paused' && typeof state.pauseUntil === 'number'
    ? `隐私暂停至 ${new Date(state.pauseUntil).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
    : descriptions[state.status]
  if (label.textContent !== text) label.textContent = text
  label.dataset.state = state.status
  label.title = text
  privacy.dataset.paused = String(state.status === 'paused')
  byId('input-settings').hidden = state.inputReady !== false
}

mode.addEventListener('click', async () => {
  mode.disabled = true
  try {
    const next = await api.setCompact(!compact)
    if (typeof next === 'boolean') showMode(next)
  } finally {
    mode.disabled = false
  }
})
byId('input-settings').addEventListener('click', () => void api.openInputSettings())
byId('privacy').addEventListener('click', () => void api.openPrivacy())
api.onCaptureChanged(showCapture)
void api.getCapture().then(showCapture).catch(() => {})
showMode(compact)

byId('hide').addEventListener('click', () => api.hide())
byId('status').addEventListener('click', refresh)
byId('dashboard').addEventListener('click', async () => {
  try {
    if (await api.openDashboard()) return
  } catch {
    // Report failures in the status area.
  }
  showStatus('offline', '无法打开看板')
})

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (document.querySelector('.widget').classList.contains('focus-open')) byId('focus-back').click()
  else api.hide()
})

api.onSourceChanged(() => {
  lastSnapshot = undefined
  showActivity()
  showStatus('waiting', '正在连接')
  void refresh()
})

showActivity()
void refresh()
