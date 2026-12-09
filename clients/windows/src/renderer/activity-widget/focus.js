const focusNode = byId('focus-panel')
const focusButton = byId('focus-entry')
const focusBack = byId('focus-back')
const focusError = byId('focus-error')
const focusCapture = byId('focus-capture')
const focusTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })
const focusTimeWithSeconds = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
let focusState = {}
let isFocusOpen = false
let focusStage = 'start'
let focusTimer
let focusBusy = false
let focusReportRequest = 0
let focusPanelBusy = false

function showFocusError(message = '') {
  focusError.textContent = message
  focusError.hidden = !message
}

function focusClockText(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':')
}

function showFocusCapture(state = captureState) {
  if (!state) return
  const descriptions = {
    tracking: '采集中的应用会出现在本次回顾。',
    paused: '隐私暂停中，计时继续。',
    idle: '电脑空闲，计时继续。',
    locked: '锁屏期间暂停采集，计时继续。',
    suspended: '休眠期间暂停采集，计时继续。',
    'no-foreground': '等待前台应用，计时继续。',
  }
  focusCapture.textContent = descriptions[state.status] || ''
}

function setFocusStage(stage) {
  if (isFocusOpen && stage !== focusStage) void api.setFocusPanel(stage).catch(() => {})
  focusStage = stage
  for (const name of ['start', 'running', 'review']) byId('focus-' + name).hidden = name !== stage
  byId('focus-previous').hidden = !focusState.latest
  if (stage !== 'review') focusReportRequest++
  if (stage === 'running') showFocusCapture()
}

function showFocusTime() {
  const run = focusState.active
  let label = '开始专注'
  if (run) {
    const duration = run.endsAt - run.startedAt
    const left = Math.max(0, Math.min(duration, run.endsAt - Date.now()))
    const clock = focusClockText(Math.ceil(left / 1000))
    byId('focus-clock').textContent = clock
    byId('focus-progress').value = 100 * (1 - left / duration)
    label = '专注 ' + clock
    if (!left && !focusBusy) void changeFocus(() => api.getFocus())
  } else if (focusState.latest) {
    label = '专注回顾'
  }
  if (focusButton.textContent !== label) focusButton.textContent = label
  focusButton.setAttribute('aria-label', run ? '查看专注计时' : label)
  focusButton.dataset.running = String(Boolean(run))
}

function showFocus(state) {
  if (!state) return
  focusState = state
  clearInterval(focusTimer)
  if (state.active) focusTimer = setInterval(showFocusTime, 1000)
  if (isFocusOpen) {
    if (state.active) setFocusStage('running')
    else if (state.latest) {
      setFocusStage('review')
      void refreshFocusReport()
    } else setFocusStage('start')
  }
  showFocusTime()
}

async function changeFocus(action) {
  if (focusBusy) return
  const launch = byId('focus-launch')
  const stop = byId('focus-stop')
  focusBusy = true
  launch.disabled = stop.disabled = true
  showFocusError()
  try {
    showFocus(await action())
  } catch {
    showFocusError('专注状态未能保存，请重试。')
  } finally {
    focusBusy = false
    launch.disabled = stop.disabled = false
  }
}

async function refreshFocusReport() {
  const latest = focusState.latest
  if (!latest || !isFocusOpen || focusStage !== 'review') return
  const id = ++focusReportRequest
  const list = byId('focus-apps')
  const status = byId('focus-report-status')
  const button = byId('focus-retry')
  button.disabled = true
  const elapsed = Math.floor((latest.finishedAt - latest.startedAt) / 1000)
  const format = elapsed < 60 ? focusTimeWithSeconds : focusTime
  const from = new Date(latest.startedAt)
  const to = new Date(latest.finishedAt)
  const endDate = from.toDateString() === to.toDateString() ? '' : date.format(to) + ' '
  byId('focus-times').textContent = `${latest.deviceName} · ${format.format(from)}–${endDate}${format.format(to)}`
  byId('focus-elapsed').textContent = describeTime(elapsed)
  byId('focus-recorded').textContent = '—'
  list.replaceChildren()
  status.textContent = '正在读取已同步的记录…'

  let report
  try { report = await api.getFocusReport(latest.startedAt) } catch {}
  if (id !== focusReportRequest) return
  button.disabled = false
  if (report?.status !== 'ready') {
    const messages = {
      'source-changed': '这段专注对应另一台设备或服务器，请切回原来的连接。',
      unauthorized: '当前密钥无法读取记录，请在设置中检查密钥。',
    }
    status.textContent = messages[report?.status] ?? '暂时无法读取记录，连接恢复后可重试。'
    return
  }
  byId('focus-recorded').textContent = describeTime(report.seconds)
  for (const [index, [name, seconds]] of report.apps.entries()) {
    const row = byId('app-template').content.firstElementChild.cloneNode(true)
    row.style.setProperty('--app-color', colors[index % colors.length])
    row.style.setProperty('--share', `${seconds * 100 / report.seconds}%`)
    row.querySelector('.app-name').textContent = name
    row.querySelector('.app-name').title = name
    row.querySelector('.app-time').textContent = describeTime(seconds)
    list.append(row)
  }
  status.textContent = report.seconds
    ? '仅统计已同步记录，补传完成后可刷新。'
    : '这段时间暂无已同步记录。隐私暂停期间不会采集应用。'
}

async function toggleFocusPanel(open) {
  if (focusPanelBusy) return
  focusPanelBusy = true
  try {
    const next = focusState.active ? 'running' : focusState.latest ? 'review' : 'start'
    if (open) focusStage = next
    isFocusOpen = await api.setFocusPanel(open ? next : false)
    document.querySelector('.widget').classList.toggle('focus-open', isFocusOpen)
    focusNode.hidden = !isFocusOpen
    if (isFocusOpen) {
      focusBack.focus()
      await changeFocus(() => api.getFocus())
    } else {
      focusReportRequest++
      focusButton.focus()
    }
  } catch {
    showFocusError('暂时无法切换专注面板。')
  } finally {
    focusPanelBusy = false
  }
}

focusButton.addEventListener('click', () => void toggleFocusPanel(true))
focusBack.addEventListener('click', () => void toggleFocusPanel(false))
byId('focus-launch').addEventListener('click', () => {
  const minutes = Number(document.querySelector('input[name=minutes]:checked').value)
  void changeFocus(() => api.startFocus(minutes))
})
byId('focus-stop').addEventListener('click', () => {
  if (focusState.active) void changeFocus(() => api.finishFocus(focusState.active.startedAt))
})
byId('focus-again').addEventListener('click', () => setFocusStage('start'))
byId('focus-previous').addEventListener('click', () => {
  setFocusStage('review')
  void refreshFocusReport()
})
byId('focus-retry').addEventListener('click', refreshFocusReport)
api.onCaptureChanged(showFocusCapture)
api.onSourceChanged(refreshFocusReport)
void changeFocus(() => api.getFocus())
