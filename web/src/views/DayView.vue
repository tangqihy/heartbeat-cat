<template>
  <div class="day-view">
    <!-- Date navigation -->
    <div class="toolbar">
      <button class="nav-btn" aria-label="前一天" @click="changeDay(-1)">‹</button>
      <span class="date-label">{{ dateLabel }}</span>
      <button class="nav-btn" aria-label="后一天" @click="changeDay(1)" :disabled="isToday">›</button>
    </div>

    <div class="loading" v-if="loading" role="status">正在加载活动…</div>
    <div class="error" v-else-if="error" role="alert">{{ error }} <button class="secondary" @click="load">重试</button></div>
    <section v-else-if="!sessions.length" class="panel empty-day">
      <h2>这一天暂无使用记录</h2>
      <p>桌面客户端连续发送两次心跳后，时长就会显示。iOS 会在关闭应用后记录时长。</p>
      <button class="secondary" @click="load">刷新记录</button>
    </section>

    <template v-else>
      <div class="stats">
        <div class="panel stat"><span>应用使用时长</span><b>{{ formatDuration(totalDurationNoLock) }}</b><small>跨设备合计，不含锁屏</small></div>
        <div class="panel stat"><span>使用过的应用</span><b>{{ summaryNoLock.length }}</b></div>
        <div class="panel stat"><span>使用最多</span><b>{{ summaryNoLock[0]?.app_name ?? '—' }}</b><small v-if="summaryNoLock.length">{{ formatDuration(summaryNoLock[0].total_duration) }}</small></div>
      </div>
      <section class="section panel">
        <h2 class="section-title">活动时间线</h2>
        <div class="chart-box timeline-box">
          <TimelineChart :sessions="sessions" :devices="devices" :day-start="dayStart" :day-end="dayEnd" />
        </div>
      </section>
      <!-- App usage horizontal bars（不含锁屏） -->
      <section class="section panel">
        <h2 class="section-title">应用使用时长（不含锁屏）</h2>
        <div class="chart-box" :style="{ height: barChartHeight }">
          <AppUsageBar :items="summaryNoLock" />
        </div>
      </section>

      <!-- Word cloud -->
      <section class="section panel" v-if="summaryNoLock.length">
        <h2 class="section-title">应用使用 文字云</h2>
        <div class="chart-box word-cloud-box">
          <AppWordCloud :items="summaryNoLock" />
        </div>
      </section>

      <!-- Input stats (Bongo Cat) -->
      <section class="section panel">
        <h2 class="section-title">输入活动</h2>
        <InputStats :sessions="sessions" :day-start="dayStart" :day-end="dayEnd" />
      </section>

    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api, type Device, type UsageSummary, type Session } from '../api/client'
import { formatDuration, excludeLockScreen } from '../utils/colors'
import AppUsageBar from '../components/AppUsageBar.vue'
import AppWordCloud from '../components/AppWordCloud.vue'
import TimelineChart from '../components/TimelineChart.vue'
import InputStats from '../components/InputStats.vue'

const props = defineProps<{ deviceId: string; devices: Device[]; refresh: number }>()

// --- State ---
const today    = new Date()
today.setHours(0, 0, 0, 0)
const cursor   = ref(new Date(today))
const loading  = ref(false)
const error    = ref('')
const summary  = ref<UsageSummary[]>([])
const sessions = ref<Session[]>([])

// --- Computed ---
const dayStart = computed(() => Math.floor(cursor.value.getTime() / 1000))
const dayEnd = computed(() => {
  const next = new Date(cursor.value)
  next.setDate(next.getDate() + 1)
  return Math.floor(next.getTime() / 1000)
})

const isToday = computed(() => cursor.value.getTime() === today.getTime())

const dateLabel = computed(() => {
  const d = cursor.value
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short' })
})

const summaryNoLock = computed(() => excludeLockScreen(summary.value))
const totalDurationNoLock = computed(() => summaryNoLock.value.reduce((s, r) => s + r.total_duration, 0))

const barChartHeight = computed(() => {
  const n = summaryNoLock.value.length
  return `${Math.max(120, n * 32 + 32)}px`
})

// --- Methods ---
function changeDay(delta: number): void {
  const d = new Date(cursor.value)
  d.setDate(d.getDate() + delta)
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
    const [sum, sesList] = await Promise.all([
      api.getUsageSummary(dayStart.value, dayEnd.value, deviceId),
      api.getTimeline(dayStart.value, dayEnd.value, deviceId),
    ])
    if (id !== request) return
    summary.value  = sum
    sessions.value = sesList
  } catch {
    if (id !== request) return
    error.value = '加载失败，请检查服务器连接'
    summary.value = []
    sessions.value = []
  } finally {
    if (id === request) loading.value = false
  }
}

watch([cursor, () => props.deviceId, () => props.refresh], load, { immediate: true })
</script>

<style scoped>
.day-view { display: flex; flex-direction: column; gap: 24px; }

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
}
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
