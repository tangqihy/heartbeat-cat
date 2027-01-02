const api = window.activityWidget
const byId = id => document.getElementById(id)
const pin = byId('pin')
const chart = byId('hours')
const apps = byId('apps')
const empty = byId('empty')

let number, date
function formatActivity() {
  const locale = document.documentElement.lang
  number = new Intl.NumberFormat(locale)
  date = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'short' })
}
formatActivity()
window.addEventListener('cat-locale-changed', () => {
  formatActivity()
  showCapture(captureState)
  refresh()
})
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
    (hour === null ? '[[widget.peak]] ' : '') + text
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
  if (seconds < 60) return [[seconds, '[[widget.sec]]']]
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return [[minutes, '[[focus.min]]']]
  if (minutes % 60 === 0) return [[minutes / 60, '[[widget.hr]]']]
  return [[Math.floor(minutes / 60), '[[widget.hr]]'], [minutes % 60, '[[widget.min]]']]
}

function describeTime(seconds) {
  return timeParts(seconds).map(([value, unit]) => `${number.format(value)}${catI18n.t(unit)}`).join(' ')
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
  pin.title = pinned ? '[[widget.unpin]]' : '[[widget.pinWidget]]'
  pin.setAttribute('aria-label', pin.title)
  pin.disabled = false
}

function showStatus(status, text) {
  byId('status').dataset.state = status
  const compactLabel = byId('compact-sync')
  compactLabel.textContent = status === 'unauthorized' ? '[[widget.invalidKey]]' : status === 'offline' ? '[[widget.offline]]' : ''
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
  byId('device').translate = !snapshot?.device
  byId('device').textContent = snapshot?.device || '[[widget.activity]]'
  byId('device').title = snapshot?.device || ''
  const hasUsage = snapshot?.total !== undefined
  showHero(snapshot?.total)
  byId('keyboard').textContent = hasUsage ? number.format(snapshot.keyboard) : '—'
  byId('mouse').textContent = hasUsage ? number.format(snapshot.mouse) : '—'

  for (const [hour, { element, fill }] of hours.entries()) {
    const seconds = values[hour] || 0
    element.classList.toggle('future', hour > currentHour && !seconds)
    element.classList.toggle('current', hour === currentHour)
    element.title = `${String(hour).padStart(2, '0')}:00 · ${hasUsage ? describeTime(seconds) : '[[widget.noData]]'}`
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
      waiting: ['[[widget.connecting]]', '[[widget.loadingToday]]'],
      ready: ['[[widget.noActivityYet]]', '[[widget.useAnotherAppForTwoHeartbeats]]'],
      offline: ['[[widget.connectionFailed]]', '[[widget.checkServerThenClickStatusRetry]]'],
      unauthorized: ['[[widget.updateApiKey]]', '[[widget.enterServerKeyInTraySettings]]'],
    }
    const [title, details] = messages[status]
    byId('empty-heading').textContent = title
    byId('empty-details').textContent = details
  }
}

async function refresh() {
  clearTimeout(refreshTimer)
  if (document.hidden) return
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
      showStatus('ready', '[[widget.synced]]')
      break
    case 'unauthorized':
      lastSnapshot = undefined
      showActivity(view, 'unauthorized')
      showStatus('unauthorized', '[[widget.invalidKey]]')
      break
    case 'offline': {
      const sameDay = lastSnapshot && new Date(lastSnapshot.day * 1000).toDateString() === new Date().toDateString()
      showActivity(sameDay ? lastSnapshot : view.day ? view : undefined, 'offline')
      showStatus('offline', sameDay ? '[[widget.offlineLastSync]]' : '[[widget.offlineRetry]]')
      break
    }
  }
  refreshTimer = setTimeout(refresh, 30_000)
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return void refresh()
  clearTimeout(refreshTimer)
  request++
})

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
  mode.title = next ? '[[widget.expand]]' : '[[widget.toggleCompactView]]'
  mode.setAttribute('aria-label', mode.title)
  mode.querySelector('span').textContent = next ? '+' : '−'
}

function showCapture(state) {
  if (!state) return
  captureState = state
  const privacy = byId('privacy')
  const label = byId('capture-status')
  const descriptions = {
    tracking: state.activeApp ? catI18n.t('settings.recording') + ' · ' + state.activeApp : '[[widget.recording]]',
    paused: '[[settings.privacyPause]]',
    locked: '[[widget.lockedPaused]]',
    suspended: '[[widget.asleepPaused]]',
    idle: '[[widget.idlePaused]]',
    'no-foreground': '[[widget.waitingForApp]]',
  }
  const text = state.status === 'paused' && typeof state.pauseUntil === 'number'
    ? catI18n.msg('widget.pausedUntil', { time: new Date(state.pauseUntil).toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' }) })
    : descriptions[state.status]
  if (label.textContent !== text) label.textContent = text
  label.translate = !(state.status === 'tracking' && state.activeApp)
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
  showStatus('offline', '[[widget.dashboardFailed]]')
})

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (document.querySelector('.widget').classList.contains('focus-open')) byId('focus-back').click()
  else api.hide()
})

api.onSourceChanged(() => {
  lastSnapshot = undefined
  showActivity()
  showStatus('waiting', '[[widget.connecting]]')
  void refresh()
})

showActivity()
void refresh()
