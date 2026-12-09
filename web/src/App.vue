<template>
  <header class="topbar">
    <div class="topbar-inner">
      <button class="brand" @click="view = 'day'" aria-label="Heartbeat Cat 首页">
        <span class="brand-icon" aria-hidden="true">♥</span>
        Heartbeat Cat
      </button>
      <button v-if="state === 'ready' && secured" class="secondary" @click="lock">锁定看板</button>
    </div>
  </header>

  <main class="main">
    <section v-if="state !== 'ready'" class="access panel" :aria-busy="busy">
      <span class="brand-icon" aria-hidden="true">♥</span>
      <h1>{{ state === 'locked' ? '解锁看板' : '连接 Heartbeat Cat' }}</h1>
      <form v-if="state === 'locked'" @submit.prevent="loadDevices(accessKey.trim())">
        <label for="access-key">服务器 API Key</label>
        <input id="access-key" v-model="accessKey" type="password" autocomplete="off" required />
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">{{ busy ? '正在验证…' : '解锁' }}</button>
      </form>
      <p v-else-if="state === 'checking'" role="status">正在连接服务器…</p>
      <template v-else>
        <p role="alert">{{ error }}</p>
        <button class="primary" @click="loadDevices()">重新连接</button>
      </template>
    </section>

    <template v-else>
      <div class="page-header">
        <div>
          <h1>活动看板</h1>
          <p>{{ devices.length }} 台设备 · {{ timezone }}</p>
        </div>
        <button class="secondary" :disabled="busy" @click="loadDevices()">{{ busy ? '正在刷新…' : '刷新' }}</button>
      </div>
      <p v-if="error" class="notice" role="alert">{{ error }}</p>
      <nav class="nav" aria-label="看板视图">
        <button v-for="tab in tabs" :key="tab.id" :aria-current="view === tab.id ? 'page' : undefined"
          @click="view = tab.id">{{ tab.name }}</button>
      </nav>
      <section v-if="view === 'devices' || !devices.length" class="panel device-panel">
        <h2>{{ devices.length ? '已接入设备' : '连接第一台设备' }}</h2>
        <ul v-if="devices.length" class="device-list">
          <li v-for="device in devices" :key="device.id">
            <div><strong>{{ device.name }}</strong><small>{{ device.type }} · {{ device.id }}</small></div>
            <small>{{ device.last_seen ? formatSeen(device.last_seen) : '等待心跳' }}</small>
          </li>
        </ul>
        <p>在客户端中填写服务器地址 <code>{{ serverUrl }}</code>{{ secured ? ' 和相同的 API Key' : '' }}。收到心跳后，这里会显示设备。</p>
        <div class="device-links">
          <a v-for="platform in platforms" :key="platform.file" :href="`${guideBase}${platform.file}`">{{ platform.label }} 接入指南 ↗</a>
        </div>
      </section>
      <template v-else-if="view === 'day' || view === 'week'">
        <div class="filter-row">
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
        <DayView v-if="view === 'day'" :device-id="deviceId" :device-name="deviceName" :devices="devices"
          :usage-mode="effectiveUsageMode" :refresh="revision" />
        <WeekView v-else :device-id="deviceId" :device-name="deviceName" :usage-mode="effectiveUsageMode" :refresh="revision" />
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
import { USAGE_MODES } from './utils/usage-export'

const DayView = defineAsyncComponent(() => import('./views/DayView.vue'))
const WeekView = defineAsyncComponent(() => import('./views/WeekView.vue'))
const StatsView = defineAsyncComponent(() => import('./views/StatsView.vue'))
const LeaderboardView = defineAsyncComponent(() => import('./views/LeaderboardView.vue'))
const AchievementView = defineAsyncComponent(() => import('./views/AchievementView.vue'))

const tabs = [
  { id: 'day', name: '日视图' }, { id: 'week', name: '周视图' }, { id: 'stats', name: '统计' },
  { id: 'leaderboard', name: '排行榜' }, { id: 'achievement', name: '成就' }, { id: 'devices', name: '设备' },
] as const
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
      error.value = '无法连接服务器，请稍后重试。'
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
:root {
  color-scheme: dark;
  --bg: #151419;
  --panel: #1e1c24;
  --border: #37333f;
  --text: #f4eff7;
  --muted: #b4aaba;
  --accent: #deb5fa;
  font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
body { background: var(--bg); color: var(--text); min-width: 300px; font-size: 14px; }
button, input, select { font: inherit; }
button { cursor: pointer; }
button:disabled { cursor: default; opacity: .6; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
a { color: var(--accent); }
h1 { font-size: clamp(26px, 5vw, 38px); letter-spacing: -.045em; }
h2 { font-size: 17px; }
.panel { border: 1px solid var(--border); border-radius: 16px; background: var(--panel); }
.primary, .secondary, select, input {
  min-height: 40px; border-radius: 9px; border: 1px solid var(--border); padding: 8px 14px;
  background: var(--panel); color: var(--text);
}
.primary { background: var(--accent); color: #21142e; border-color: var(--accent); font-weight: 700; }
.topbar { border-bottom: 1px solid var(--border); }
.topbar-inner, .main { max-width: 1216px; margin-inline: auto; padding-inline: clamp(16px, 4vw, 44px); }
.topbar-inner { height: 66px; display: flex; align-items: center; justify-content: space-between; }
.brand { display: inline-flex; gap: 10px; align-items: center; background: none; color: var(--text); border: 0; font-size: 17px; font-weight: 750; }
.brand-icon { display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 11px; color: #2f173d; background: var(--accent); }
.main { padding-block: 36px 60px; }
.page-header { display: flex; justify-content: space-between; align-items: end; gap: 12px; margin-bottom: 26px; }
.page-header p, .device-panel p, .device-list small { color: var(--muted); }
.page-header p { margin-top: 6px; }
.nav { display: flex; flex-wrap: wrap; gap: 5px; padding-bottom: 12px; border-bottom: 1px solid var(--border); margin-bottom: 20px; }
.nav button { padding: 10px 14px; border-radius: 9px; background: transparent; color: var(--muted); border: 0; }
.nav button:hover, .nav button[aria-current] { color: var(--accent); background: #302538; }
.filter-row { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px 14px; margin-bottom: 16px; color: var(--muted); }
.filter-control { display: flex; align-items: center; gap: 7px; }
.filter-row select { max-width: min(70vw, 320px); }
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
.notice, .access [role='alert'] { color: #ffb8bb; margin-block: 8px; }
</style>
