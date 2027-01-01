<template>
  <header class="topbar">
    <div class="topbar-inner">
      <button class="brand" @click="openDay(today)" aria-label="Heartbeat Cat 首页">
        <img class="brand-icon" :src="goldenPet" alt="" width="40" height="40" />
        Heartbeat Cat
      </button>
      <nav v-if="state === 'ready'" class="nav" aria-label="看板视图">
        <button v-for="tab in visibleTabs" :key="tab.id" :aria-current="view === tab.id ? 'page' : undefined"
          :aria-label="tab.name" @click="view = tab.id"><img class="game-icon" width="21" height="21" :src="gameIcon(tabIcons[tab.id])" alt=""><span class="full-label">{{ tab.name }}</span><span class="short-label">{{ shortLabels[tab.id] }}</span></button>
      </nav>
      <button v-if="state === 'ready' && secured" class="secondary" @click="lock">锁定看板</button>
    </div>
  </header>

  <main class="main">
    <section v-if="state !== 'ready'" class="access panel" :aria-busy="busy">
      <img class="brand-icon" :src="goldenPet" alt="" width="40" height="40" />
      <h1>{{ state === 'locked' ? '解锁看板' : '连接 Heartbeat Cat' }}</h1>
      <form v-if="state === 'locked'" @submit.prevent="loadDevices(accessKey.trim())">
        <label for="access-key">服务器 API Key</label>
        <input id="access-key" v-model="accessKey" type="password" autocomplete="off" required />
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">{{ busy ? '正在验证…' : '解锁' }}</button>
      </form>
      <p v-else-if="state === 'checking'" role="status">{{ local ? '正在读取本机记录…' : '正在连接服务器…' }}</p>
      <template v-else>
        <p role="alert">{{ error }}</p>
        <button class="primary" @click="loadDevices()">重新连接</button>
      </template>
    </section>

    <template v-else>
      <div class="page-header">
        <div>
          <h1>{{ titles[view] }}</h1>
          <p>{{ devices.length }} 台设备 · {{ timezone }}</p>
        </div>
        <div v-if="devices.length && (view === 'day' || view === 'week')" class="filter-row">
          <div class="filter-control">
            <label for="device-filter">设备</label>
            <select id="device-filter" v-model="deviceId">
              <option value="all">全部设备</option>
              <option v-for="device in devices" :key="device.id" :value="device.id">{{ device.name }}</option>
            </select>
          </div>
          <div v-if="deviceId === 'all'" class="filter-control">
            <label for="usage-mode">统计口径</label>
            <select id="usage-mode" v-model="usageMode">
              <option v-for="(label, mode) in USAGE_MODES" :key="mode" :value="mode">{{ label }}</option>
            </select>
          </div>
        </div>
        <button class="secondary refresh" :disabled="busy" @click="loadDevices()">{{ busy ? '刷新中…' : '刷新' }}</button>
      </div>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <DataManagementView v-if="view === 'data'" :devices="devices" :timezone="timezone" @changed="loadDevices()" />
      <section v-else-if="view === 'devices' || !devices.length" class="panel device-panel">
        <h2>{{ devices.length ? '已接入设备' : '连接第一台设备' }}</h2>
        <ul v-if="devices.length" class="device-list">
          <li v-for="device in devices" :key="device.id">
            <div><strong>{{ device.name }}</strong><small>{{ device.type }}</small></div>
            <small>{{ device.last_seen ? formatSeen(device.last_seen) : '等待心跳' }}</small>
          </li>
        </ul>
        <p v-if="local">{{ devices.length ? '活动记录保存在这台电脑上。' : '切换到其他应用，操作几秒后刷新即可查看本机记录。' }}</p>
        <p v-else>在客户端中填写服务器地址 <code>{{ serverUrl }}</code>{{ secured ? ' 和相同的 API Key' : '' }}。收到心跳后，这里会显示设备。</p>
        <div v-if="!local" class="device-links">
          <a v-for="platform in platforms" :key="platform.file" :href="`${guideBase}${platform.file}`">{{ platform.label }} 接入指南 ↗</a>
        </div>
      </section>
      <template v-else-if="view === 'day' || view === 'week'">
        <DayView v-model:date="selectedDate" v-if="view === 'day'" :device-id="deviceId" :device-name="deviceName" :devices="devices"
          :usage-mode="effectiveUsageMode" :refresh="revision" />
        <WeekView v-else v-model:date="selectedDate" @open-day="openDay" :device-id="deviceId" :device-name="deviceName" :usage-mode="effectiveUsageMode" :refresh="revision" />
      </template>
      <template v-else-if="profiles.length">
        <div class="filter-row">
          <label for="profile-filter">猫咪档案</label>
          <select id="profile-filter" v-model="userId">
            <option v-for="profile in profiles" :key="profile.id" :value="profile.id">{{ profile.name }}</option>
          </select>
        </div>
        <StatsView v-if="view === 'stats'" :key="`${userId}:${revision}`" :user-id="userId" />
        <LeaderboardView v-else-if="view === 'leaderboard'" :key="`${userId}:${revision}`" :user-id="userId" />
        <AchievementView v-else :key="`${userId}:${revision}`" :user-id="userId" />
      </template>
      <section v-else class="panel device-panel">
        <h2>等待猫咪档案</h2>
        <p>连接 Windows 或 macOS 桌面客户端后，档案会自动出现在这里。</p>
        <button class="secondary" @click="view = 'devices'">查看接入方式</button>
      </section>
    </template>
  </main>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { api, ApiError, saveAccessKey, type Device, type UsageMode } from './api/client'
import goldenPet from '../../clients/windows/src/renderer/bongo-cat/sprites/golden.png'
import { gameIcon } from './utils/game-icons'
import { useLocalDay } from './utils/local-day'
import { USAGE_MODES } from './utils/usage-export'

const DayView = defineAsyncComponent(() => import('./views/DayView.vue'))
const WeekView = defineAsyncComponent(() => import('./views/WeekView.vue'))
const StatsView = defineAsyncComponent(() => import('./views/StatsView.vue'))
const LeaderboardView = defineAsyncComponent(() => import('./views/LeaderboardView.vue'))
const AchievementView = defineAsyncComponent(() => import('./views/AchievementView.vue'))
const DataManagementView = defineAsyncComponent(() => import('./views/DataManagementView.vue'))

const tabs = [
  { id: 'day', name: '日视图' }, { id: 'week', name: '周视图' }, { id: 'stats', name: '统计' },
  { id: 'leaderboard', name: '排行榜' }, { id: 'achievement', name: '成就' }, { id: 'devices', name: '设备' },
  { id: 'data', name: '数据管理' },
] as const
const local = window.location.protocol === 'heartbeat:'
const visibleTabs = tabs.filter(tab => !local || tab.id !== 'leaderboard')
const shortLabels = { day: '每日', week: '每周', stats: '统计', leaderboard: '排行', achievement: '成就', devices: '设备', data: '数据' }
const titles = { day: '每日活动', week: '每周活动', stats: '猫咪统计', leaderboard: '排行榜', achievement: '成就', devices: '设备', data: '数据管理' }
const tabIcons = { day: 'heart', week: 'task', stats: 'paw', leaderboard: 'trophy', achievement: 'box-golden', devices: 'keyboard', data: 'bag' }
const today = useLocalDay()
const selectedDate = ref(today.value)
watch(today, (now, before) => {
  if (selectedDate.value.getTime() === before.getTime()) selectedDate.value = now
})
function openDay(date: Date) {
  selectedDate.value = date
  view.value = 'day'
  window.scrollTo(0, 0)
}
const platforms = [
  { file: 'client-windows.md', label: 'Windows / macOS' },
  { file: 'client-linux.md', label: 'Linux / Steam Deck' },
  { file: 'client-ios.md', label: 'iOS' },
]
const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const serverUrl = window.location.origin
const guideBase = 'https://github.com/tangqihy/heartbeat-cat/blob/main/docs/'
const state = ref<'checking' | 'locked' | 'ready' | 'error'>('checking')
const view = ref<typeof tabs[number]['id']>('day')
const secured = ref(false)
const busy = ref(false)
const error = ref('')
const accessKey = ref('')
const deviceId = ref('all')
const modeKey = 'heartbeat-cat.usage-mode'
const usageMode = ref<UsageMode>(localStorage.getItem(modeKey) === 'deduplicated' ? 'deduplicated' : 'device_sum')
const effectiveUsageMode = computed(() => deviceId.value === 'all' ? usageMode.value : 'device_sum')
const deviceName = computed(() => devices.value.find(device => device.id === deviceId.value)?.name ?? '全部设备')
watch(usageMode, mode => localStorage.setItem(modeKey, mode))
const userId = ref('')
const devices = ref<Device[]>([])
const revision = ref(0)
let request = 0

const profiles = computed(() => {
  const byId = new Map<string, string>()
  for (const device of devices.value) {
    if (device.user_id) byId.set(device.user_id, device.profile_name ?? device.name)
  }
  return [...byId].map(([id, name]) => ({ id, name }))
})

function lock(): void {
  request++
  saveAccessKey('')
  accessKey.value = ''
  devices.value = []
  error.value = ''
  busy.value = false
  state.value = 'locked'
  secured.value = true
}

async function loadDevices(key?: string): Promise<void> {
  const id = ++request
  busy.value = true
  error.value = ''
  try {
    const list = await api.getDevices(key ?? (state.value === 'checking' ? '' : undefined))
    if (id !== request) return
    if (key) saveAccessKey(key)
    secured.value ||= Boolean(key)
    accessKey.value = ''
    devices.value = list
    if (!list.some(device => device.id === deviceId.value)) deviceId.value = 'all'
    if (!profiles.value.some(profile => profile.id === userId.value)) userId.value = profiles.value[0]?.id ?? ''
    revision.value++
    state.value = 'ready'
  } catch (err) {
    if (id !== request) return
    if (err instanceof ApiError && err.status === 401) {
      saveAccessKey('')
      state.value = 'locked'
      if (key) error.value = 'API Key 无效，请检查后重试。'
    } else {
      error.value = local ? '暂时无法读取本机记录，请稍后重试。' : '无法连接服务器，请稍后重试。'
      if (state.value === 'checking') state.value = 'error'
    }
  } finally {
    if (id === request) busy.value = false
  }
}

const formatSeen = (ts: number) => new Date(ts * 1000).toLocaleString('zh-CN', {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
})

onMounted(() => {
  window.addEventListener('heartbeat-unauthorized', lock)
  loadDevices(sessionStorage.getItem('heartbeat-cat.api-key') ?? undefined)
})
onUnmounted(() => window.removeEventListener('heartbeat-unauthorized', lock))
</script>

<style>
@import '../../clients/windows/src/renderer/branding/theme.css';
:root {
  --panel: var(--surface);
  --raised: var(--surface-raised);
  --border: var(--line);
  --text: var(--ink);
  --danger: #ffaaa2;
  --panel-radius: 12px;
}
@media (prefers-color-scheme: light) { :root { --danger: #a13832; } }
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--bg); color: var(--text); min-width: 300px; font-size: 14px; }
button, input, select { font: inherit; }
button { cursor: pointer; }
button:disabled { cursor: default; opacity: .6; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
a { color: var(--accent); }
h1 { font-size: clamp(23px, 3vw, 30px); letter-spacing: -.045em; }
h2 { font-size: 17px; }
.panel { border: 1px solid var(--border); border-radius: var(--panel-radius); background: var(--panel); }
.primary, .secondary, select, input {
  min-height: 40px; border-radius: 5px; border: 1px solid var(--border); padding: 8px 14px;
  background: var(--panel); color: var(--text);
}
.primary { background: var(--action); color: var(--action-ink); border-color: var(--action); font-weight: 700; }
.secondary:not(:disabled):hover { background: var(--raised); }
.topbar { background: var(--panel); border-bottom: 1px solid var(--border); }
.topbar-inner, .main { max-width: 1256px; margin-inline: auto; padding-inline: clamp(16px, 4vw, 44px); }
.topbar-inner { display: flex; align-items: center; min-height: 70px; gap: 12px; }
.brand { display: inline-flex; gap: 8px; align-items: center; background: none; color: var(--text); border: 0; font-size: 18px; font-weight: 750; white-space: nowrap; }
.brand-icon { display: block; object-fit: contain; image-rendering: pixelated; }
.main { padding-block: 26px 60px; }
.page-header { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-bottom: 20px; }
.page-header > :first-child { margin-right: auto; }
.page-header p, .device-panel p, .device-list small { color: var(--muted); }
.page-header p { margin-top: 4px; font-size: 12px; }
.nav { display: flex; gap: 4px; margin-left: auto; overflow-x: auto; }
.nav button { display: flex; align-items: center; gap: 6px; padding: 10px; border-radius: 7px; background: transparent; color: var(--muted); border: none; white-space: nowrap; }
.short-label { display: none; }
.nav button:hover { color: var(--text); background: var(--raised); }
.nav button[aria-current] { color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); font-weight: 700; }
.filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; color: var(--muted); }
.main > .filter-row { margin-bottom: 16px; }
.filter-control { display: flex; align-items: center; gap: 7px; }
.filter-row select { max-width: min(60vw, 240px); }
.topbar .secondary { white-space: nowrap; }
select { cursor: pointer; }
body { font-variant-numeric: tabular-nums; }
@media (max-width: 1060px) {
  .topbar-inner { flex-wrap: wrap; padding-block: 10px; gap: 6px; justify-content: space-between; }
  .nav { width: 100%; order: 3; }
}
@media (max-width: 800px) {
  .page-header .filter-row { order: 3; width: 100%; }
  .filter-control { flex: 1; min-width: 0; }
  .filter-control label { position: absolute; clip-path: inset(50%); }
  .filter-control select { width: 100%; padding-inline: 6px; }
  .nav { display: grid; grid-template-columns: repeat(7, 1fr); }
  .full-label { display: none; }
  .short-label { display: inline; }
  .nav button { flex-direction: column; gap: 3px; justify-content: center; padding: 6px 0; font-size: 13px; }
  .main { padding-top: 16px; }
}

.access { width: min(100%, 430px); margin: 8vh auto; padding: 28px; display: grid; gap: 16px; }
.access form { display: grid; gap: 10px; }
.access p { color: var(--muted); }
.device-panel { padding: 24px; display: grid; gap: 16px; }
.device-panel .secondary { justify-self: start; }
.device-panel code { overflow-wrap: anywhere; }
.device-links { display: flex; flex-wrap: wrap; gap: 12px 24px; }
.device-list { display: grid; gap: 8px; list-style: none; }
.device-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 18px; padding: 12px 0; border-bottom: 1px solid var(--border); overflow-wrap: anywhere; }
.device-list li div { display: grid; gap: 4px; }
.notice, .access [role='alert'] { color: var(--danger); margin-block: 8px; }
</style>
