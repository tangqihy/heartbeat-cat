<template>
  <section class="panel interaction" aria-labelledby="week-interaction-title">
    <header>
      <div>
        <h3 id="week-interaction-title">交互时长</h3>
        <p>{{ description }}</p>
      </div>
      <button class="secondary" :disabled="!hasData" @click="$emit('export')">导出交互 CSV</button>
    </header>
    <template v-if="hasData">
      <div class="interaction-totals">
        <div><span>{{ currentLabel }}</span><strong data-testid="current-interaction">{{ amount(current) }}</strong></div>
        <div><span>前一周</span><strong data-testid="previous-interaction">{{ amount(previous) }}</strong></div>
      </div>
      <table>
        <thead><tr><th scope="col">星期</th><th scope="col">{{ currentLabel }}</th><th scope="col">前一周</th></tr></thead>
        <tbody>
          <tr v-for="day in days" :key="day.name">
            <th scope="row">{{ day.name }}</th><td>{{ amount(day.current) }}</td><td>{{ amount(day.previous) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="hasMissing">暂无记录的日期未收到分钟级数据。</p>
    </template>
    <p v-else data-testid="week-interaction-empty">这两个统计时段暂无分钟级记录。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  currentLabel: string
  description: string
  days: Array<{ name: string; current: number | null; previous: number | null }>
}>()
defineEmits<{ export: [] }>()

function total(period: 'current' | 'previous'): number | null {
  const recorded = props.days.flatMap(day => day[period] ?? [])
  return recorded.length ? recorded.reduce((sum, minutes) => sum + minutes, 0) : null
}

const current = computed(() => total('current'))
const previous = computed(() => total('previous'))
const hasData = computed(() => current.value !== null || previous.value !== null)
const hasMissing = computed(() => props.days.some(day => day.current === null || day.previous === null))
const amount = (minutes: number | null) => minutes === null ? '暂无记录' : `${minutes} 分钟`
</script>

<style scoped>
.interaction { min-width: 0; padding: clamp(12px, 2vw, 20px); display: grid; gap: 12px; }
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; }
h3 { font-size: 15px; font-weight: 660; }
p { color: var(--muted); font-size: 12px; }
header p { margin-top: 5px; }
.interaction-totals { display: flex; flex-wrap: wrap; gap: 12px 30px; }
.interaction-totals span { display: block; color: var(--muted); margin-bottom: 4px; }
.interaction-totals strong { color: var(--sage); font-size: clamp(17px, 3vw, 23px); }
table { width: 100%; border-collapse: collapse; text-align: left; table-layout: fixed; font-variant-numeric: tabular-nums; }
th, td { border-top: 1px solid var(--border); padding: 7px 8px 7px 0; }
thead th { color: var(--muted); font-size: 12px; }
tbody th { font-weight: 500; }
</style>
