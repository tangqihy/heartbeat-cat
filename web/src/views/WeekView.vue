<template>
  <div class="week-view">
    <!-- Week navigation -->
    <div class="toolbar">
      <button class="nav-btn" aria-label="前一周" @click="changeWeek(-1)">‹</button>
      <span class="date-label">{{ weekLabel }}</span>
      <button class="nav-btn" aria-label="后一周" @click="changeWeek(1)" :disabled="isCurrentWeek">›</button>
    </div>

    <div class="loading" v-if="loading">加载中…</div>
    <div class="error" v-else-if="error" role="alert">{{ error }} <button class="secondary" @click="load">重试</button></div>

    <template v-else>
      <!-- 总时长（不含锁屏） -->
      <div class="stats panel" v-if="weekTotalNoLock > 0">
        <span class="stat">所选周总时长 <b>{{ formatDuration(weekTotalNoLock) }}</b> <span class="stat-hint">(不含锁屏)</span></span>
      </div>

      <section class="section panel">
        <h2 class="section-title">每日应用使用时长（不含锁屏）</h2>
        <div class="chart-box">
          <div class="empty" v-if="!hasData">暂无数据</div>
          <v-chart v-else :option="chartOption" autoresize style="height: 360px" />
        </div>
      </section>

      <section class="section panel" v-if="wordCloudItems.length">
        <h2 class="section-title">应用使用 文字云</h2>
        <div class="chart-box word-cloud-box">
          <AppWordCloud :items="wordCloudItems" />
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api, type WeeklyEntry } from '../api/client'
import { getAppColor, formatDuration, excludeLockScreen } from '../utils/colors'
import AppWordCloud from '../components/AppWordCloud.vue'

const props = defineProps<{ deviceId: string; refresh: number }>()

// --- State ---
function thisMonday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  const day = d.getDay()
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1))
  return d
}

const weekStart = ref(thisMonday())
const loading   = ref(false)
const error     = ref('')
const entries   = ref<WeeklyEntry[]>([])

// --- Computed ---
const weekBounds = computed(() => Array.from({ length: 8 }, (_, index) => {
  const day = new Date(weekStart.value)
  day.setDate(day.getDate() + index)
  return Math.floor(day.getTime() / 1000)
}))

const isCurrentWeek = computed(() => weekStart.value.getTime() === thisMonday().getTime())

const weekLabel = computed(() => {
  const start = weekStart.value
  const end   = new Date(start)
  end.setDate(end.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
  const year = start.getFullYear()
  return `${year}年 ${fmt(start)} – ${fmt(end)}`
})

const DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

const entriesNoLock = computed(() => excludeLockScreen(entries.value))
const weekTotalNoLock = computed(() => entriesNoLock.value.reduce((s, e) => s + e.total_duration, 0))

/** 按应用汇总时长，供词云使用 */
const wordCloudItems = computed(() => {
  const map = new Map<string, number>()
  for (const e of entriesNoLock.value) {
    map.set(e.app_name, (map.get(e.app_name) ?? 0) + e.total_duration)
  }
  return [...map].map(([app_name, total_duration]) => ({ app_name, total_duration }))
})

// Build ECharts stacked bar data（不含锁屏）
const chartOption = computed(() => {
  const list = entriesNoLock.value
  const apps = [...wordCloudItems.value].sort((a, b) => b.total_duration - a.total_duration)

  const series = apps.map(({ app_name: appName }) => {
    const data = Array<number>(7).fill(0)
    for (const e of list) {
      if (e.app_name === appName && e.day_index >= 0 && e.day_index < 7) {
        data[e.day_index] += e.total_duration
      }
    }
    return {
      name: appName,
      type: 'bar',
      stack: 'total',
      data,
      itemStyle: { color: getAppColor(appName) },
      emphasis: { focus: 'series' },
    }
  })

  return {
    backgroundColor: 'transparent',
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      axisPointer: { type: 'shadow' },
      formatter: (params: any[]) => {
        const lines = params
          .filter((p) => p.value > 0)
          .sort((a, b) => b.value - a.value)
          .map((p) => `${p.seriesName}: ${formatDuration(p.value)}`)
        const total = params.reduce((s: number, p: any) => s + p.value, 0)
        return [params[0].name, ...lines, `合计 ${formatDuration(total)}`].join('\n')
      },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      textStyle: { color: '#aaa', fontSize: 11 },
      pageTextStyle: { color: '#aaa' },
    },
    grid: { left: 8, right: 8, top: 8, bottom: 60, containLabel: true },
    xAxis: {
      type: 'category',
      data: DAY_NAMES,
      axisLabel: { color: '#aaa' },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: '#888',
        formatter: (v: number) => formatDuration(v),
      },
      splitLine: { lineStyle: { color: '#2a2a2a' } },
    },
    series,
  }
})

const hasData = computed(() => entriesNoLock.value.length > 0)

// --- Methods ---
function changeWeek(delta: number): void {
  const d = new Date(weekStart.value)
  d.setDate(d.getDate() + delta * 7)
  if (d > thisMonday()) return
  weekStart.value = d
}

let request = 0
async function load(): Promise<void> {
  const id = ++request
  loading.value = true
  error.value = ''
  try {
    const deviceId = props.deviceId !== 'all' ? props.deviceId : undefined
    const result = await api.getWeeklyUsage(weekBounds.value, deviceId)
    if (id === request) entries.value = result
  } catch {
    if (id !== request) return
    error.value = '加载失败，请检查服务器连接'
    entries.value = []
  } finally {
    if (id === request) loading.value = false
  }
}

watch([weekStart, () => props.deviceId, () => props.refresh], load, { immediate: true })
</script>

<style scoped>
.week-view { display: flex; flex-direction: column; gap: 24px; }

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

.date-label { font-size: 16px; color: #eee;  }

.stats {
  display: flex;
  gap: 24px;
  padding: 10px 16px;
  background: #1c1c1c;
  border-radius: 8px;
  font-size: 13px;
  color: #aaa;
}
.stat b { color: #eee; }
.stat-hint { font-size: 11px; color: #666; }
.word-cloud-box { min-height: 0; }

.loading { color: #666; text-align: center; padding: 40px; }
.error { color: #ef5350; text-align: center; padding: 40px; }

.section { padding: clamp(12px, 2vw, 20px); min-width: 0; }
.section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 8px;
}
.chart-box { width: 100%; }
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 200px;
  color: #555;
  font-size: 14px;
}
</style>
