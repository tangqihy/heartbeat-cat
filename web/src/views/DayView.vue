<template>
  <div class="day-view">
    <!-- Date navigation -->
    <div class="toolbar">
      <button class="nav-btn" aria-label="前一天" @click="changeDay(-1)">‹</button>
      <span class="date-label">{{ dateLabel }}</span>
      <button class="nav-btn" aria-label="后一天" @click="changeDay(1)" :disabled="isToday">›</button>
      <button class="secondary export" :disabled="loading || !!error || !summary.length" @click="exportDay">导出 CSV</button>
    </div>

    <div class="loading" v-if="loading" role="status">正在加载活动…</div>
    <div class="error" v-else-if="error" role="alert">{{ error }} <button class="secondary" @click="load">重试</button></div>
    <template v-else>
      <div v-if="sessions.length" class="stats">
        <div class="panel stat"><span>前台停留时长</span><b>{{ formatDuration(totalDurationNoLock) }}</b><small>{{ usageDescription(usageMode, deviceId) }}</small></div>
        <div class="panel stat"><span>使用过的应用</span><b>{{ recordedApps.length }}</b></div>
        <div class="panel stat"><span>使用最多</span><b>{{ recordedApps[0]?.app_name ?? '—' }}</b><small v-if="recordedApps.length">{{ formatDuration(recordedApps[0].total_duration) }}</small></div>
      </div>
      <section class="panel interaction-day" aria-labelledby="interaction-heading">
        <div>
          <h2 id="interaction-heading">交互时长</h2>
          <strong data-testid="day-interaction">{{ interactionMinutes === null ? '暂无分钟级记录' : `${interactionMinutes} 分钟` }}</strong>
          <p>{{ interactionDescription(usageMode, deviceId) }}</p>
        </div>
        <button class="secondary" :disabled="interactionMinutes === null" @click="exportInteraction">导出交互 CSV</button>
      </section>

      <section v-if="!sessions.length" class="panel empty-day">
        <h2>这一天暂无前台停留记录</h2>
        <p>桌面客户端连续发送两次心跳后，时长就会显示。iOS 会在关闭应用后记录时长。</p>
        <button class="secondary" @click="load">刷新记录</button>
      </section>
      <template v-else>
        <section class="section panel">
          <h2 class="section-title">活动时间线</h2>
          <p v-if="usageMode === 'deduplicated'" class="timeline-note">时间线保留各设备的原始活动，输入次数按各设备实测值相加。</p>
          <div class="chart-box timeline-box">
            <TimelineChart :sessions="sessions" :devices="devices" :day-start="dayStart" :day-end="dayEnd" />
          </div>
        </section>
        <!-- App usage horizontal bars（不含锁屏） -->
        <section class="section panel">
          <h2 class="section-title">应用使用时长（不含锁屏）</h2>
          <div class="chart-box" :style="{ height: barChartHeight }">
            <AppUsageBar :items="recordedApps" />
          </div>
        </section>

        <!-- Word cloud -->
        <section class="section panel" v-if="recordedApps.length">
          <h2 class="section-title">应用使用 文字云</h2>
          <div class="chart-box word-cloud-box">
            <AppWordCloud :items="recordedApps" />
          </div>
        </section>

        <!-- Input stats (Bongo Cat) -->
        <section class="section panel">
          <h2 class="section-title">输入活动</h2>
          <InputStats :sessions="inputSessions" :day-start="dayStart" :day-end="dayEnd" />
        </section>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api, type Device, type UsageSummary, type Session, type UsageMode } from '../api/client'
import { excludeLockScreen, formatDuration } from '../utils/colors'
import AppUsageBar from '../components/AppUsageBar.vue'
import AppWordCloud from '../components/AppWordCloud.vue'
import TimelineChart from '../components/TimelineChart.vue'
import InputStats from '../components/InputStats.vue'
import { csvScope, downloadUsageCsv, localDateKey, interactionDescription, INTERACTION_HEADER, SCOPE_HEADERS, usageDescription, USAGE_HEADERS } from '../utils/usage-export'

const props = defineProps<{ deviceId: string; deviceName: string; devices: Device[]; usageMode: UsageMode; refresh: number }>()

// --- State ---
const today    = new Date()
today.setHours(0, 0, 0, 0)
const cursor   = ref(new Date(today))
const loading  = ref(false)
const error    = ref('')
const summary  = ref<UsageSummary[]>([])
const sessions = ref<Session[]>([])
const interactionMinutes = ref<number | null>(null)

// --- Computed ---
const dayStart = computed(() => Math.floor(cursor.value.getTime() / 1000))
const dayEnd = computed(() => {
  const day = cursor.value
  return Math.floor(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime() / 1000)
})

const isToday = computed(() => cursor.value.getTime() === today.getTime())

const dateLabel = computed(() => {
  const d = cursor.value
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
})

const inputSessions = computed(() => excludeLockScreen(sessions.value))
const recordedApps = computed(() => summary.value.filter(row => row.total_duration > 0))
const totalDurationNoLock = computed(() => summary.value.reduce((s, r) => s + r.total_duration, 0))

const barChartHeight = computed(() => {
  const n = recordedApps.value.length
  return `${Math.max(120, n * 32 + 32)}px`
})

// --- Methods ---
function changeDay(delta: number): void {
  const current = cursor.value
  const d = new Date(current.getFullYear(), current.getMonth(), current.getDate() + delta)
  if (d > today) return
  cursor.value = d
}

let request = 0
async function load(): Promise<void> {
  const id = ++request
  loading.value = true
  error.value = ''
  try {
    const deviceId = props.deviceId !== 'all' ? props.deviceId : undefined
    const report = await api.getDayReport(dayStart.value, dayEnd.value, props.usageMode, deviceId)
    if (id !== request) return
    summary.value = report.summary
    sessions.value = report.timeline
    interactionMinutes.value = report.interaction_minutes ?? null
  } catch {
    if (id !== request) return
    error.value = '加载失败，请检查服务器连接'
    summary.value = []
    sessions.value = []
    interactionMinutes.value = null
  } finally {
    if (id === request) loading.value = false
  }
}

function exportDay(): void {
  const date = localDateKey(dayStart.value)
  const scope = csvScope(props.deviceId, props.deviceName, props.usageMode)
  downloadUsageCsv(`heartbeat-cat-day-${date}-${props.usageMode}.csv`, ['日期', ...SCOPE_HEADERS, '应用', ...USAGE_HEADERS],
    summary.value.map(row => [date, ...scope, row.app_name, row.total_duration, row.total_keyboard, row.total_mouse]),
  )
}

function exportInteraction(): void {
  if (interactionMinutes.value === null) return
  const date = localDateKey(dayStart.value)
  const scope = csvScope(props.deviceId, props.deviceName, props.usageMode)
  downloadUsageCsv(`heartbeat-cat-day-interaction-${date}-${props.usageMode}.csv`,
    ['日期', ...SCOPE_HEADERS, INTERACTION_HEADER], [[date, ...scope, interactionMinutes.value]])
}

watch([cursor, () => props.deviceId, () => props.usageMode, () => props.refresh], load, { immediate: true })
</script>

<style scoped>
.day-view { display: flex; flex-direction: column; gap: 24px; }

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.export { margin-left: auto; }
.timeline-note { color: var(--muted); margin-bottom: 8px; font-size: 12px; }
.nav-btn {
  background: #2a2a2a;
  border: 1px solid #444;
  color: #ccc;
  padding: 4px 14px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 18px;
  line-height: 1;
}
.nav-btn:disabled { opacity: 0.3; cursor: default; }
.nav-btn:not(:disabled):hover { background: #333; }

.date-label { font-size: 16px; color: #eee; }

.interaction-day { padding: clamp(12px, 2vw, 20px); display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 12px; }
.interaction-day strong { display: block; margin-block: 6px; color: #c3ebdc; font-size: clamp(18px, 3vw, 27px); }
.interaction-day p { color: var(--muted); font-size: 12px; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.stat { display: grid; align-content: start; gap: 6px; padding: clamp(12px, 2vw, 20px); color: var(--muted); }
.stat b { color: var(--text); font-size: clamp(17px, 3vw, 27px); overflow-wrap: anywhere; }
.stat small { color: var(--muted); }
.word-cloud-box { min-height: 0; }
.loading, .error, .empty-day { padding: 24px; color: var(--muted); }
.error { color: #ffb8bb; }
.empty-day { display: grid; gap: 12px; }
.empty-day button { justify-self: start; }
.section { padding: clamp(12px, 2vw, 20px); min-width: 0; }
.section-title { color: var(--text); margin-bottom: 12px; }
.chart-box { width: 100%; }
.timeline-box { height: 220px; }
</style>
