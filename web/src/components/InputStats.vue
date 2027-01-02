<template>
  <div class="input-stats" v-if="totalKeyboard > 0 || totalMouse > 0">
    <div class="stats-row">
      <img class="cat-mini" :src="bobtailPet" width="72" height="72" alt="" />
      <!-- Counters -->
      <div class="counters">
        <div class="counter-card">
          <img class="game-icon" :src="gameIcon('keyboard')" width="24" height="24" alt="">
          <span class="counter-value">{{ formatNum(totalKeyboard) }}</span>
          <span class="counter-label">[[dashboard.keystrokes]]</span>
        </div>
        <div class="counter-card">
          <img class="game-icon" :src="gameIcon('mouse')" width="24" height="24" alt="">
          <span class="counter-value">{{ formatNum(totalMouse) }}</span>
          <span class="counter-label">[[dashboard.clicks]]</span>
        </div>
      </div>
    </div>
    <!-- Hourly activity chart -->
    <div class="hourly-chart" v-if="hasHourlyData">
      <v-chart :option="chartOption" autoresize style="height: 120px" />
    </div>
  </div>
  <p v-else class="input-empty">[[dashboard.noInputRecordedForPeriod]]</p>
</template>

<script setup lang="ts">
import { t } from '../locale'
import { gameIcon } from '../utils/game-icons'
import { computed } from 'vue'
import { chartTheme } from '../utils/chart-theme'
import bobtailPet from '../../../clients/windows/src/renderer/bongo-cat/sprites/bobtail.png'
import type { Session } from '../api/client'

const props = defineProps<{ sessions: Session[]; dayStart: number; dayEnd: number }>()

const totalKeyboard = computed(() => props.sessions.reduce((s, r) => s + r.keyboard_events, 0))
const totalMouse    = computed(() => props.sessions.reduce((s, r) => s + r.mouse_events, 0))

const hourlyData = computed(() => {
  const kb = Array<number>(24).fill(0)
  const ms = Array<number>(24).fill(0)
  for (let from = props.dayStart; from < props.dayEnd;) {
    const hour = new Date(from * 1000).getHours()
    const to = Math.min(from + 3600, props.dayEnd)
    for (const session of props.sessions) {
      const start = Math.max(from, session.start_time)
      const end = Math.min(to, session.end_time)
      if (end <= start) continue
      const allocate = (count: number) =>
        Math.floor(count * ((end - session.start_time) / session.duration))
        - Math.floor(count * ((start - session.start_time) / session.duration))
      kb[hour] += allocate(session.keyboard_events)
      ms[hour] += allocate(session.mouse_events)
    }
    from = to
  }
  return { kb, ms }
})

const hasHourlyData = computed(() =>
  hourlyData.value.kb.some(v => v > 0) || hourlyData.value.ms.some(v => v > 0)
)

const chartOption = computed(() => ({
  backgroundColor: 'transparent',
  tooltip: { backgroundColor: chartTheme().panel, borderColor: chartTheme().grid, textStyle: { color: chartTheme().text }, trigger: 'axis', axisPointer: { type: 'shadow' } },
  legend: { show: false },
  grid: { left: 8, right: 8, top: 8, bottom: 24, containLabel: true },
  xAxis: {
    type: 'category',
    data: Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`),
    axisLabel: { color: chartTheme().axis, fontSize: 10, interval: 3, hideOverlap: true },
  },
  yAxis: {
    type: 'value',
    splitNumber: 3, axisLabel: { color: chartTheme().axis, fontSize: 10 },
    splitLine: { lineStyle: { color: chartTheme().grid } },
  },
  series: [
    {
      name: t('common.keyboard'), type: 'bar', stack: 'total',
      data: hourlyData.value.kb,
      itemStyle: { color: chartTheme().sage },
      barMaxWidth: 16,
    },
    {
      name: t('common.mouse'), type: 'bar', stack: 'total',
      data: hourlyData.value.ms,
      itemStyle: { color: chartTheme().coral },
      barMaxWidth: 16,
    },
  ],
}))

function formatNum(n: number): string {
  if (n >= 100_000) return (n / 1000).toFixed(0) + 'k'
  if (n >= 10_000) return (n / 1000).toFixed(1) + 'k'
  return n.toLocaleString()
}
</script>

<style scoped>
.input-empty { color: var(--muted); }
.input-stats {
  border-radius: 8px;
  padding: 16px;
}
.stats-row {
  display: flex;
  align-items: center;
  gap: 20px;
}
.cat-mini {
  flex-shrink: 0;
  image-rendering: pixelated;
}

.counters { display: flex; justify-content: space-evenly; gap: 24px; flex: 1; }
.counter-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.counter-icon { font-size: 20px; }
.counter-value { font-size: 24px; font-weight: 700; color: var(--text); font-variant-numeric: tabular-nums; }
.counter-label { font-size: 11px; color: var(--muted); }
@media (max-width: 400px) {
  .input-stats { padding: 0; }
  .stats-row, .counters { gap: 8px; }
  .cat-mini { width: 46px; height: 46px; }
  .counter-value { font-size: 19px; }
}

.hourly-chart { margin-top: 12px; }
</style>
