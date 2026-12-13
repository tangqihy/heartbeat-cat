<template>
  <div class="day-view">
    <div class="toolbar">
      <div class="navigator">
        <button class="secondary" aria-label="前一天" @click="changeDay(-1)">‹</button>
        <input type="date" aria-label="选择日期" :value="localDateKey(dayStart)" :max="localDateKey(today.getTime()/1000)" @change="pickDay">
        <button class="secondary" aria-label="后一天" @click="changeDay(1)" :disabled="isToday">›</button>
        <button class="secondary" @click="cursor = today" :disabled="isToday">今天</button>
      </div>
      <div class="exports">
        <button class="secondary" :disabled="loading || !!error || !summary.length" @click="exportDay">导出 CSV</button>
        <button class="secondary" :disabled="loading || !!error || interactionMinutes === null" @click="exportInteraction">导出交互 CSV</button>
      </div>
    </div>
    <div class="loading" v-if="loading" role="status">正在加载活动…</div>
    <div class="error" v-else-if="error" role="alert">{{ error }} <button class="secondary" @click="load">重试</button></div>
    <template v-else>
      <section class="stats panel" aria-label="每日概览">
        <div class="stat">
          <h2>前台停留时长</h2><strong>{{ formatDuration(totalDurationNoLock) }}</strong>
          <small>已排除锁屏</small>
        </div>
        <div class="stat">
          <h2>交互时长</h2><strong data-testid="day-interaction">{{ interactionMinutes === null ? '—' : interactionMinutes + ' 分钟' }}</strong>
          <small>{{ interactionMinutes === null ? '暂无分钟级记录' : '有键鼠输入的分钟' }}</small>
        </div>
        <div class="stat">
          <h2>使用过的应用</h2><strong>{{ recordedApps.length }}</strong>
          <small>按应用名合并</small>
        </div>
        <div class="stat">
          <h2>使用最多</h2><strong :class="{ long: (top?.app_name.length ?? 0) > 9 }" :title="top?.app_name">{{ top?.app_name ?? '—' }}</strong>
          <small>{{ top ? formatDuration(top.total_duration) : '暂无记录' }}</small>
        </div>
        <div class="window" aria-hidden="true"><img :src="golden" alt=""><img :src="bobtail" alt=""></div>
      </section>
      <details class="rules">
        <summary>统计说明</summary>
        <p>{{ usageDescription(usageMode, deviceId) }}</p>
        <p>{{ interactionDescription(usageMode, deviceId) }}</p>
      </details>
      <section v-if="!sessions.length" class="panel empty-day">
        <h2>这一天暂无前台停留记录</h2>
        <p>桌面客户端连续发送两次心跳后，时长就会显示。iOS 会在关闭应用后记录时长。</p>
        <button class="secondary" @click="load">刷新记录</button>
      </section>
      <template v-else>
        <section class="section panel">
          <div class="heading">
            <h2>活动时间线</h2>
            <button v-if="selected" class="clear" @click="selected = ''">取消高亮 · {{ selected }} ×</button>
            <small v-else>按设备显示 · 当地时间</small>
          </div>
          <p v-if="usageMode === 'deduplicated'" class="timeline-note">时间线保留各设备的原始活动，输入次数按各设备实测值相加。</p>
          <div :style="{ height: timelineHeight }">
            <TimelineChart :sessions="sessions" :devices="devices" :day-start="dayStart" :day-end="dayEnd" :highlight="selected" />
          </div>
        </section>
        <div class="columns">
          <section class="section panel">
            <div class="heading">
              <h2>应用排行</h2>
              <input type="search" v-model="search" aria-label="搜索应用" placeholder="搜索应用">
            </div>
            <p class="hint" role="status">{{ selected ? '时间线已高亮 ' + selected + '，再次点击取消' : '点击应用，在时间线上高亮使用时段' }}</p>
            <div class="rankings">
              <button v-for="row in filtered" :key="row.app_name" :aria-pressed="selected === row.app_name"
                @click="selected = selected === row.app_name ? '' : row.app_name">
                <span :title="row.app_name">{{ row.app_name }}</span>
                <b>{{ formatDuration(row.total_duration) }}</b>
                <small>{{ Math.round(row.total_duration * 100 / totalDurationNoLock) }}%</small>
                <i><i :style="{ width: row.total_duration * 100 / totalDurationNoLock + '%', background: getAppColor(row.app_name) }"></i></i>
              </button>
              <p v-if="!filtered.length">没有匹配的应用</p>
            </div>
          </section>
          <section class="section panel">
            <div class="heading"><h2>输入活动</h2><small>按小时分布</small></div>
            <InputStats :sessions="inputSessions" :day-start="dayStart" :day-end="dayEnd" />
          </section>
        </div>
        <details class="section panel" v-if="recordedApps.length">
          <summary>应用词云</summary>
          <AppWordCloud :items="recordedApps" />
        </details>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api, type Device, type UsageSummary, type Session, type UsageMode } from '../api/client'
import { excludeLockScreen, formatDuration, getAppColor } from '../utils/colors'
import golden from '../../../clients/windows/src/renderer/bongo-cat/sprites/golden.png'
import bobtail from '../../../clients/windows/src/renderer/bongo-cat/sprites/bobtail.png'
import AppWordCloud from '../components/AppWordCloud.vue'
import TimelineChart from '../components/TimelineChart.vue'
import InputStats from '../components/InputStats.vue'
import { csvScope, downloadUsageCsv, localDateKey, interactionDescription, INTERACTION_HEADER, SCOPE_HEADERS, usageDescription, USAGE_HEADERS } from '../utils/usage-export'
import { shiftDay, useLocalDay } from '../utils/local-day'

const props = defineProps<{ deviceId: string; deviceName: string; devices: Device[]; usageMode: UsageMode; refresh: number }>()

// --- State ---
const today    = useLocalDay()
const cursor = defineModel<Date>('date', { required: true })
const selected = ref('')
const search = ref('')
const loading  = ref(false)
const error    = ref('')
const summary  = ref<UsageSummary[]>([])
const sessions = ref<Session[]>([])
const interactionMinutes = ref<number | null>(null)

// --- Computed ---
const dayStart = computed(() => Math.floor(cursor.value.getTime() / 1000))
const dayEnd = computed(() => Math.floor(shiftDay(cursor.value, 1).getTime() / 1000))

const isToday = computed(() => cursor.value.getTime() === today.value.getTime())

const inputSessions = computed(() => excludeLockScreen(sessions.value))
const recordedApps = computed(() => summary.value.filter(row => row.total_duration > 0))
const totalDurationNoLock = computed(() => summary.value.reduce((s, r) => s + r.total_duration, 0))

const top = computed(() => recordedApps.value[0])
const filtered = computed(() => recordedApps.value.filter(row =>
  row.app_name.toLowerCase().includes(search.value.trim().toLowerCase())))
const timelineHeight = computed(() => 60 + 44 * new Set(sessions.value.map(row => row.device_id)).size + 'px')

function pickDay(event: Event) {
  const input = event.target as HTMLInputElement
  const day = new Date(input.value + 'T00:00:00')
  if (input.validity.valid && day <= today.value) cursor.value = day
  else input.value = localDateKey(dayStart.value)
}

// --- Methods ---
function changeDay(delta: number): void {
  const d = shiftDay(cursor.value, delta)
  if (d > today.value) return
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
    if (!recordedApps.value.some(row => row.app_name === selected.value)) selected.value = ''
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
watch([cursor, () => props.deviceId, () => props.usageMode], () => {
  selected.value = search.value = ''
})
</script>

<style scoped>
.day-view { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
.toolbar, .navigator, .exports, .heading { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.toolbar, .heading { justify-content: space-between; }
.toolbar :is(button,input), .heading input { padding: 6px 11px; min-height: 36px; }
.navigator button[aria-label] { font: 22px/1 sans-serif; }
.stats { display: grid; position: relative; grid-template-columns: repeat(4, minmax(0, 1fr)) 24%; overflow: hidden; align-items: center; }
.stat { display: grid; gap: 6px; padding-inline: clamp(14px,2vw,26px); }
.stat + .stat { border-left: 1px solid var(--border); }
.stat h2 { font-size: 14px; font-weight: 500; color: var(--muted); }
.stat strong { font-size: clamp(21px,2.3vw,32px); letter-spacing: -.035em; }
.stat strong, .rankings span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stat strong.long { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; white-space: normal; font-size: 17px; line-height: 1.2; }
.stat:first-child strong { color: var(--gold); }
.stat:nth-child(2) strong { color: var(--sage); }
.window { height: 146px; display: flex; justify-content: center; align-items: end; background: url('../../../clients/windows/src/renderer/branding/window.svg') center bottom / cover; }
.window img { width: 44%; max-width: 124px; image-rendering: pixelated; }
.window img + img { margin-left: -6%; }
small, .rules, .hint, .timeline-note { font-size: 12px; color: var(--muted); }
.rules { line-height: 1.7; margin-top: -6px; }
summary { cursor: pointer; }
summary:hover, .clear { color: var(--accent); }
.clear { background: none; border: none; overflow-wrap: anywhere; }
.heading input { width: min(55%, 176px); background: var(--bg); font-size: 13px; }
.heading { margin-bottom: 10px; }
.hint { margin-bottom: 8px; overflow-wrap: anywhere; }
.loading, .error, .empty-day { padding: 24px; color: var(--muted); }
.error { color: var(--danger); }
.empty-day { display: grid; gap: 12px; }
.empty-day button { justify-self: start; }
.section { padding: clamp(14px, 2vw, 22px); min-width: 0; }
.columns { display: grid; grid-template-columns: 1.15fr 1fr; gap: 16px; }
.rankings { max-height: 245px; overflow-y: auto; scrollbar-width: thin; }
.rankings button { display: grid; align-items: baseline; grid-template-columns: minmax(0,1fr) auto 42px; width: 100%; gap: 7px 8px; padding: 9px 8px; text-align: left; color: inherit; background: transparent; border: none; border-radius: 6px; outline-offset: -2px; }
.rankings button:hover, .rankings button[aria-pressed=true] { background: var(--raised); }
.rankings small { text-align: right; }
.rankings i { display: block; grid-column: 1 / -1; border-radius: 2px; height: 5px; background: var(--track); min-width: 2px; }
@media(max-width: 950px) {
  .stats { grid-template-columns: repeat(4, minmax(0,1fr)); padding-block: 18px; }
  .window { display: none; }
}
@media(max-width: 760px) {
  .columns { grid-template-columns: minmax(0,1fr); }
  .stats { grid-template-columns: repeat(2,minmax(0,1fr)); row-gap: 20px; }
  .stat:nth-child(3) { border-left: none; }
  .toolbar { gap: 10px; }
  .navigator { gap: 4px; }
  .toolbar :is(button,input) { padding-inline: 8px; }
}
</style>
