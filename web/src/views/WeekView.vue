<template>
  <div class="week-view">
    <header class="report-header">
      <div>
        <h2>[[week.weeklyReport]]</h2>
        <p>{{ dateRange(weekStart) }} <span aria-hidden="true">·</span> {{ msg('week.compare', { period: dateRange(shiftDay(weekStart, -7)) }) }}</p>
      </div>
      <div class="toolbar" aria-label="[[week.chooseWeek]]">
        <button class="secondary arrow" aria-label="[[dashboard.previousWeek]]" @click="changeWeek(-1)">‹</button>
        <button class="secondary" :disabled="isCurrentWeek" @click="weekStart = monday(today)">[[friends.week]]</button>
        <button class="secondary arrow" aria-label="[[week.nextWeek]]" :disabled="isCurrentWeek" @click="changeWeek(1)">›</button>
        <button class="secondary" :disabled="loading || !!error || !exportRows.length" @click="exportWeek">[[day.exportCsv]]</button>
      </div>
    </header>

    <div v-if="loading" class="report-message panel" role="status">[[week.loadingReport]]</div>
    <div v-else-if="error" class="report-message panel" role="alert">
      {{ error }} <button class="secondary" @click="load">[[common.retry]]</button>
    </div>

    <template v-else-if="report && summary && windowUsed">
      <div class="filters">
        <p>
          <template v-if="isPartial">{{ msg('week.cutoff', { cutoff: cutoffLabel }) }} </template>
          {{ usageDescription(usageMode, deviceId) }}
        </p>
        <div class="date-filter" role="group" aria-label="[[week.includedDates]]">
          <button :aria-pressed="!workdays" @click="workdays = false">[[week.allDays]]</button>
          <button :aria-pressed="workdays" @click="workdays = true">[[week.weekdays]]</button>
        </div>
      </div>

      <section class="metrics" aria-label="[[week.timeSummary]]">
        <article class="metric panel current">
          <p><span class="swatch"></span>{{ selectedLabel }}[[day.activeTime]]</p>
          <strong data-testid="current-total">{{ formatDuration(summary.totals.current) }}</strong>
        </article>
        <article class="metric panel previous">
          <p><span class="swatch"></span>[[dashboard.previousWeek]]{{ isPartial ? ' '+ '[[week.samePeriod]]' : '' }}</p>
          <strong data-testid="previous-total">{{ formatDuration(summary.totals.previous) }}</strong>
        </article>
        <article class="metric panel change">
          <p>[[week.timeChange]]</p>
          <strong v-if="summary.totals.previous" data-testid="week-change">{{ percentChange }}</strong>
          <strong v-else data-testid="week-change">{{ summary.totals.current ? '[[dashboard.noBaseline]]' : '[[widget.noData]]' }}</strong>
          <small v-if="summary.totals.previous">{{ msg('week.activeTime', { delta: formatChange(summary.totals.current - summary.totals.previous) }) }}</small>
        </article>
      </section>

      <div v-if="summary.apps.length" class="report-charts">
        <section class="panel report-card">
          <div class="card-header">
            <h3>[[week.dailyActiveTime]]</h3>
            <div class="chart-legend">
              <span><i class="swatch current"></i>{{ selectedLabel }}</span>
              <span><i class="swatch previous"></i>[[dashboard.previousWeek]]</span>
            </div>
          </div>
          <div class="chart" aria-label="[[week.activeTimeByWeekdayForBoth]]">
            <div class="chart-scale" aria-hidden="true">
              <span>{{ formatDuration(dailyMax) }}</span><span>{{ formatDuration(dailyMax / 2) }}</span><span>0</span>
            </div>
            <div class="chart-grid" aria-hidden="true"></div>
            <button v-for="(day, index) in summary.days" :key="day.name" class="chart-day"
              :aria-pressed="selectedDay === index" :aria-label="dayDescription(day, index)"
              :disabled="index >= includedDays" :title="dayDescription(day, index)" @click="selectDay(index)">
              <div class="chart-pair" aria-hidden="true">
                <span class="current" :style="{ height: barSize(day.current, dailyMax) }"></span>
                <span class="previous" :style="{ height: barSize(day.previous, dailyMax) }"></span>
              </div>
              <span class="day-label" aria-hidden="true">{{ day.name }}</span>
            </button>
          </div>
          <button v-if="selectedDay !== null" class="secondary" @click="emit('open-day', shiftDay(weekStart, selectedDay))">{{ msg('week.viewDay', { day: WEEKDAYS[selectedDay] }) }}</button>
        </section>

        <section class="panel report-card">
          <div class="card-header"><h3>[[week.categories]]</h3></div>
          <ul class="categories">
            <li v-for="category in summary.categories" :key="category.key ?? 'uncategorized'">
              <p>
                <span><i class="category-dot" :style="{ backgroundColor: categoryColor(category.key) }"></i>{{ categoryName(category.key) }}</span>
                <span class="category-values" :aria-label="msg('week.categoryComparison', { label: selectedLabel, current: formatDuration(category.current), previous: formatDuration(category.previous) })">
                  {{ formatDuration(category.current) }} <span aria-hidden="true">／</span> {{ formatDuration(category.previous) }}
                </span>
              </p>
              <div class="category-bars" aria-hidden="true">
                <span class="current" :style="{ width: barSize(category.current, categoryMax) }"></span>
                <span class="previous" :style="{ width: barSize(category.previous, categoryMax) }"></span>
              </div>
            </li>
          </ul>
        </section>
      </div>
      <p v-else class="report-message panel">[[week.noAppRecordsForEitherPeriod]]</p>

      <WeekInteraction :current-label="selectedLabel" :description="interactionDescription(usageMode, deviceId)" :days="interactionDays" @export="exportInteraction" />

      <section v-if="summary.apps.length" class="panel report-card app-card">
        <div class="card-header">
          <div>
            <h3>[[week.appDetails]]<template v-if="selectedDay !== null"> · {{ WEEKDAYS[selectedDay] }}</template></h3>
            <p>[[week.changeCategoryUpdatePastReportsAs]]</p>
          </div>
          <div class="app-filters">
            <button v-if="selectedDay !== null" class="secondary" @click="selectedDay = null">[[week.fullWeek]]</button>
            <input v-model="search" type="search" aria-label="[[day.searchApps]]" placeholder="[[day.searchApps]]">
          </div>
        </div>
        <p v-if="notice" role="status" class="category-notice">{{ notice }}</p>
        <div v-if="filteredApps.length" class="app-grid app-header" aria-hidden="true">
          <span>[[day.app]]</span><span>[[week.category]]</span><span>{{ selectedLabel }}</span><span>[[dashboard.previousWeek]]</span><span>[[week.change]]</span>
        </div>
        <ul class="applications">
          <li v-for="application in filteredApps.slice(0, limit)" :key="application.key" class="app-grid app-row">
            <strong class="app-name" translate="no">{{ application.app_name }}</strong>
            <button v-if="application.editable" class="classification" :class="{ manual: application.overridden }"
              :aria-label="msg('week.editCategory', { app: application.app_name })" @click="editCategory(application)">
              <span>{{ categoryName(application.category) }}</span><small v-if="application.overridden">[[week.manual]]</small><span aria-hidden="true">⌄</span>
            </button>
            <span v-else class="muted">{{ categoryName(application.category) }}</span>
            <span class="amount"><span class="value-label">{{ selectedLabel }}</span>{{ formatDuration(application.current) }}</span>
            <span class="amount"><span class="value-label">[[dashboard.previousWeek]]</span>{{ formatDuration(application.previous) }}</span>
            <span class="amount"><span class="value-label">[[week.change]]</span>{{ formatChange(application.current - application.previous) }}</span>
          </li>
        </ul>
        <p v-if="!filteredApps.length" class="muted">{{ search.trim() ? '[[week.noMatches]]' : '[[week.noRecords]]' }}</p>
        <button v-if="filteredApps.length > limit" class="secondary more" @click="limit += 12">[[dashboard.showMoreApps]]</button>
      </section>

      <details v-if="wordCloudItems.length" class="panel report-card word-cloud">
        <summary>{{ msg('week.appCloud', { label: selectedLabel }) }}</summary>
        <AppWordCloud :items="wordCloudItems" />
      </details>
    </template>

    <dialog ref="dialog" class="category-dialog panel" aria-labelledby="category-title" @cancel="onCancel" @close="editing = null">
      <form v-if="editing" @submit.prevent="saveCategory">
        <div>
          <h3 id="category-title">[[week.editCategoryTitle]]</h3>
          <p class="edit-name">{{ editing.app_name }}</p>
        </div>
        <label for="app-category">[[week.category]]</label>
        <select id="app-category" v-model="choice" :disabled="saving" autofocus>
          <option value="auto">[[week.resetCategory]]</option>
          <option v-for="(meta, key) in report?.categories" :key="key" :value="key">{{ entry('category', String(key), 'name', meta.name) }}</option>
          <option value="uncategorized">[[week.uncategorized]]</option>
        </select>
        <p class="muted">[[week.appliesAppsWithNamePastRewards]]</p>
        <p v-if="saveError" class="save-error" role="alert">{{ saveError }}</p>
        <div class="dialog-actions">
          <button type="button" class="secondary" :disabled="saving" @click="dialog?.close()">[[common.cancel]]</button>
          <button class="primary" :disabled="saving">{{ saving ? '[[wardrobe.saving]]' : '[[week.saveCategory]]' }}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { msg, entry } from '../locale'
import { computed, nextTick, ref, watch } from 'vue'
import { api, type UsageMode, type WeeklyComparison } from '../api/client'
import { formatDuration } from '../utils/colors'
import { comparisonWindow, monday, summarizeWeek, WEEKDAYS, type ComparedApp } from '../utils/weekly-comparison'
import { shiftDay, useLocalDay } from '../utils/local-day'
import AppWordCloud from '../components/AppWordCloud.vue'
import WeekInteraction from '../components/WeekInteraction.vue'
import { csvScope, downloadUsageCsv, localDateKey, interactionDescription, INTERACTION_HEADER, SCOPE_HEADERS, usageDescription, USAGE_HEADERS } from '../utils/usage-export'

const props = defineProps<{ deviceId: string; deviceName: string; usageMode: UsageMode; refresh: number }>()

const today = useLocalDay()
const date = defineModel<Date>('date', { required: true })
const emit = defineEmits<{ 'open-day': [date: Date] }>()
const weekStart = ref(monday(date.value))
watch(weekStart, start => { date.value = start.getTime() === monday(today.value).getTime() ? today.value : start })
const loading = ref(false)
const error = ref('')
const report = ref<WeeklyComparison>()
const windowUsed = ref<ReturnType<typeof comparisonWindow>>()
const workdays = ref(false)
const selectedDay = ref<number | null>(null)
const search = ref('')
const limit = ref(12)
const notice = ref('')
const dialog = ref<HTMLDialogElement>()
const editing = ref<ComparedApp | null>(null)
const choice = ref('auto')
const saveError = ref('')
const saving = ref(false)

const isCurrentWeek = computed(() => weekStart.value.getTime() === monday(today.value).getTime())
const selectedLabel = computed(() => isCurrentWeek.value ? '[[friends.week]]' : '[[week.selectedWeek]]')
const summary = computed(() => report.value && summarizeWeek(report.value, workdays.value))
const isPartial = computed(() => windowUsed.value && windowUsed.value.until < windowUsed.value.bounds[7])
const includedDays = computed(() => {
  const window = windowUsed.value
  return window ? window.bounds.slice(0, 7).filter(day => day < window.until).length : 0
})
const interactionDays = computed(() => {
  const data = report.value?.interaction
  const length = Math.min(includedDays.value, workdays.value ? 5 : 7)
  return WEEKDAYS.slice(0, length).map((name, index) => ({
    name,
    current: data?.current[index] ?? null,
    previous: data?.previous[index] ?? null,
  }))
})
const cutoffLabel = computed(() => {
  if (!windowUsed.value) return ''
  const cutoff = new Date(windowUsed.value.until * 1000)
  return `${WEEKDAYS[(cutoff.getDay() + 6) % 7]} ${cutoff.toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' })}`
})
const dailyMax = computed(() => {
  const max = Math.max(1, ...(summary.value?.days ?? []).flatMap(day => [day.current, day.previous]))
  const unit = max > 3600 ? 3600 : max > 60 ? 120 : 2
  return Math.ceil(max / unit) * unit
})
const categoryMax = computed(() => Math.max(1, ...((summary.value?.categories ?? []).flatMap(category => [category.current, category.previous]))))
const percentFormat = new Intl.NumberFormat(document.documentElement.lang, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })
const percentChange = computed(() => {
  const totals = summary.value?.totals
  return totals?.previous ? percentFormat.format((totals.current - totals.previous) / totals.previous) : ''
})
const filteredApps = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  const day = selectedDay.value
  const data = report.value
  const apps = day === null || !data ? summary.value?.apps : summarizeWeek({
    ...data,
    current: data.current.filter(entry => entry.day_index === day),
    previous: data.previous.filter(entry => entry.day_index === day),
  }, workdays.value).apps
  return (apps ?? []).filter(application => application.key.includes(keyword))
})
const exportRows = computed(() => {
  const data = report.value
  const ranges = windowUsed.value
  if (!data || !ranges) return []

  const names = new Map(data.applications.map(app => [app.app_name, app]))
  const selected = new Set(filteredApps.value.map(app => app.key))
  const scope = csvScope(props.deviceId, props.deviceName, props.usageMode)
  const periods = [
    { label: selectedLabel.value, entries: data.current, bounds: ranges.bounds, until: ranges.until },
    { label: '[[dashboard.previousWeek]]', entries: data.previous, bounds: ranges.previousBounds, until: ranges.previousUntil },
  ]
  return periods.flatMap(({ label, entries, bounds, until }) => {
    const cutoff = new Date(until * 1000).toISOString()
    return entries.flatMap(row => {
      const app = names.get(row.app_name)
      if (!app || !selected.has(app.key) || (workdays.value && row.day_index >= 5)
        || (selectedDay.value !== null && row.day_index !== selectedDay.value)) return []
      return [[localDateKey(bounds[row.day_index]), label, cutoff, ...scope, row.app_name, categoryName(app.category),
        row.total_duration, row.total_keyboard, row.total_mouse]]
    })
  })
})

function exportWeek(): void {
  if (!windowUsed.value) return
  const date = localDateKey(windowUsed.value.bounds[0])
  downloadUsageCsv(`heartbeat-cat-week-${date}-${props.usageMode}.csv`,
    ['[[day.date]]', '[[week.comparisonPeriod]]', '[[week.cutoffUtc]]', ...SCOPE_HEADERS, '[[day.app]]', '[[week.category]]', ...USAGE_HEADERS],
    exportRows.value)
}

function exportInteraction(): void {
  const ranges = windowUsed.value
  if (!ranges) return
  const scope = csvScope(props.deviceId, props.deviceName, props.usageMode)
  const periods = [
    { key: 'current', label: selectedLabel.value, bounds: ranges.bounds, until: ranges.until },
    { key: 'previous', label: '[[dashboard.previousWeek]]', bounds: ranges.previousBounds, until: ranges.previousUntil },
  ] as const
  const rows = periods.flatMap(({ key, label, bounds, until }) =>
    interactionDays.value.map((day, index) => [
      localDateKey(bounds[index]), label, new Date(until * 1000).toISOString(), ...scope, day[key] ?? '',
    ]),
  )
  downloadUsageCsv(`heartbeat-cat-week-interaction-${localDateKey(ranges.bounds[0])}-${props.usageMode}.csv`,
    ['[[day.date]]', '[[week.comparisonPeriod]]', '[[week.cutoffUtc]]', ...SCOPE_HEADERS, INTERACTION_HEADER], rows)
}

const wordCloudItems = computed(() => (summary.value?.apps ?? []).filter(application => application.current)
  .map(application => ({ app_name: application.app_name, total_duration: application.current })))

function dateRange(start: Date): string {
  const fmt = new Intl.DateTimeFormat(document.documentElement.lang, { year: 'numeric', month: 'short', day: 'numeric' })
  return fmt.format(start) + ' – ' + fmt.format(shiftDay(start, 6))
}

function categoryName(key: string | null): string {
  return key ? entry('category', key, 'name', report.value?.categories[key]?.name ?? '[[week.uncategorized]]') : '[[week.uncategorized]]'
}

function categoryColor(key: string | null): string {
  return key ? report.value?.categories[key]?.color ?? '#a49aaa' : '#a49aaa'
}

function barSize(seconds: number, maximum: number): string {
  return `${seconds ? Math.max(1, seconds * 100 / maximum) : 0}%`
}

function formatChange(delta: number): string {
  if (!delta) return '[[week.unchanged]]'
  return `${delta > 0 ? '+' : '−'}${formatDuration(Math.abs(delta))}`
}

function dayDescription(day: { name: string; current: number; previous: number }, index: number): string {
  return index >= includedDays.value ? msg('week.excluded', { day: day.name })
    : msg('week.dayComparison', { day: day.name, label: selectedLabel.value, current: formatDuration(day.current), previous: formatDuration(day.previous) })
}

function selectDay(index: number): void {
  selectedDay.value = selectedDay.value === index ? null : index
}

function changeWeek(delta: number): void {
  const next = shiftDay(weekStart.value, delta * 7)
  if (next <= monday(today.value)) weekStart.value = next
}

let request = 0
async function load(): Promise<void> {
  const id = ++request
  const ranges = comparisonWindow(weekStart.value, new Date())
  loading.value = true
  error.value = ''
  notice.value = ''
  try {
    const response = await api.getWeeklyComparison(ranges, props.usageMode, props.deviceId === 'all' ? undefined : props.deviceId)
    if (id !== request) return
    report.value = response
    windowUsed.value = ranges
  } catch {
    if (id === request) error.value = '[[week.loadFailed]]'
  } finally {
    if (id === request) loading.value = false
  }
}

async function editCategory(application: ComparedApp): Promise<void> {
  editing.value = application
  choice.value = application.overridden ? application.category ?? 'uncategorized' : 'auto'
  saveError.value = ''
  await nextTick()
  dialog.value?.showModal()
}

function onCancel(event: Event): void {
  if (saving.value) event.preventDefault()
}

async function saveCategory(): Promise<void> {
  if (!editing.value || saving.value) return
  const application = editing.value
  saving.value = true
  saveError.value = ''
  try {
    const saved = await api.setAppCategory(application.app_name, choice.value === 'uncategorized' ? null : choice.value)
    if (report.value) {
      report.value.applications = report.value.applications.map(item =>
        item.key === saved.key ? { ...saved, app_name: item.app_name } : item)
    }
    notice.value = saved.overridden
      ? msg('week.categorySaved', { app: application.app_name, category: categoryName(saved.category) })
      : msg('week.autoCategory', { app: application.app_name })
    dialog.value?.close()
  } catch {
    saveError.value = '[[week.saveCategoryFailed]]'
  } finally {
    saving.value = false
  }
}

watch([weekStart, () => props.deviceId, () => props.usageMode, () => props.refresh], load, { immediate: true })
watch(today, (current, previous) => {
  if (weekStart.value.getTime() !== monday(previous).getTime()) return
  const nextWeek = monday(current)
  if (nextWeek.getTime() === weekStart.value.getTime()) void load()
  else weekStart.value = nextWeek
})
watch([workdays, weekStart, () => props.deviceId], () => { selectedDay.value = null })
watch([search, selectedDay], () => { limit.value = 12 })
</script>

<style scoped>
.week-view { display: grid; gap: 18px; }
.report-header, .card-header, .filters { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px 18px; }
.report-header h2 { font-size: clamp(24px, 4vw, 32px); letter-spacing: -.035em; }
.report-header p, .filters p, .card-header p, .muted, .metric p, .metric small, .edit-name { color: var(--muted); }
.report-header p, .card-header p, .edit-name { margin-top: 6px; }
.toolbar { display: flex; flex-wrap: wrap; gap: 6px; }
.toolbar .arrow { font-size: 20px; line-height: 1; }
.filters p { font-size: 12px; }
.date-filter { display: flex; gap: 2px; padding: 3px; background: var(--panel); border: 1px solid var(--border); border-radius: 9px; }
.date-filter button { border: 0; border-radius: 6px; color: var(--muted); background: transparent; padding: 6px 9px; }
.date-filter button[aria-pressed=true] { color: var(--text); background: var(--raised); }

.metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.metric { padding: clamp(9px, 2vw, 18px); display: grid; align-content: start; gap: 7px; min-height: 100px; }
.metric.current { background: var(--raised); }
.metric p { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.metric strong { font-size: clamp(16px, 3.3vw, 32px); font-weight: 680; overflow-wrap: anywhere; letter-spacing: -.045em; font-variant-numeric: tabular-nums; }
.metric.change strong { color: var(--gold); }
.swatch { display: inline-block; width: 8px; height: 8px; border-radius: 3px; flex-shrink: 0; }
.current .swatch, .swatch.current, .chart-pair .current, .category-bars .current { background: var(--sage); }
.previous .swatch, .swatch.previous, .chart-pair .previous, .category-bars .previous { background: var(--gold); }

.report-charts { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 14px; align-items: stretch; }
.report-card { min-width: 0; padding: clamp(12px, 2vw, 20px); }
.report-card h3, summary { font-size: 15px; font-weight: 660; }
.chart-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; color: var(--muted); font-size: 12px; }
.chart-legend > span { display: flex; align-items: center; gap: 4px; }
.chart { position: relative; display: flex; height: 188px; gap: 8px; margin: 22px 0 0; padding-left: 49px; }
.chart-scale { position: absolute; display: flex; flex-direction: column; justify-content: space-between; left: 0; width: 43px; top: -5px; bottom: 18px; color: var(--muted); font-size: 10px; text-align: right; }
.chart-grid { position: absolute; inset: 0 0 24px 49px; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); background: linear-gradient(var(--border) 1px, transparent 1px) 0 0 / 100% 25%; pointer-events: none; }
.chart-day { flex: 1; position: relative; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: end; gap: 6px; padding: 0; border: 0; background: none; border-radius: 5px; }
.chart-pair { display: flex; align-items: end; justify-content: center; gap: 3px; height: 100%; width: 100%; }
.chart-pair > span { width: clamp(5px, 34%, 24px); border-radius: 4px 4px 0 0; }
.day-label { height: 18px; flex-shrink: 0; color: var(--muted); font-size: 11px; white-space: nowrap; }
.chart-day:not(:disabled):hover, .chart-day[aria-pressed=true] { background: color-mix(in srgb, var(--sage) 18%, transparent); }
.chart-day[aria-pressed=true] .day-label { color: var(--accent); }

.categories { margin-top: 16px; list-style: none; display: grid; gap: 12px; }
.categories p { display: flex; align-items: baseline; justify-content: space-between; gap: 5px; font-size: 12px; }
.category-dot { display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 2px; }
.category-values { font-variant-numeric: tabular-nums; color: var(--muted); }
.category-bars { display: grid; gap: 3px; margin-top: 5px; }
.category-bars span { border-radius: 0 3px 3px 0; height: 4px; }

.app-card .card-header { margin-bottom: 16px; }
.app-card p { font-size: 12px; }
.app-filters { display: flex; flex-wrap: wrap; gap: 6px; }
.app-card input { max-width: 100%; min-width: 0; }
.applications { list-style: none; }
.app-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) repeat(3, minmax(60px, .68fr)); align-items: center; gap: 8px 12px; }
.app-header { color: var(--muted); font-size: 11px; padding: 6px 0; }
.app-row { padding: 9px 0; border-top: 1px solid var(--border); }
.app-name { font-weight: 620; overflow-wrap: anywhere; }
.amount { font-variant-numeric: tabular-nums; }
.classification { justify-self: start; display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; min-height: 32px; border: 1px solid var(--border); border-radius: 7px; background: var(--panel); color: var(--text); padding: 4px 8px; }
.classification:hover, .classification.manual { background: var(--raised); }
.classification small { font-size: 10px; color: var(--accent); }
.value-label { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.more { margin-top: 10px; }
.category-notice { color: var(--sage); padding-bottom: 10px; }
.word-cloud summary { cursor: pointer; color: var(--muted); }

.report-message { padding: 18px; color: var(--muted); }
.report-message button { margin-left: 8px; }
.category-dialog { margin: auto; color: var(--text); width: min(392px, calc(100vw - 28px)); padding: 18px; }
.category-dialog::backdrop { background: #232b37bd; }
.category-dialog form { display: grid; gap: 10px; }
.edit-name { overflow-wrap: anywhere; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 7px; }
.save-error { color: var(--danger); }

@media (max-width: 700px) {
  .report-charts { grid-template-columns: 1fr; }
  .app-header { display: none; }
  .app-row { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .app-row .classification, .app-row > .muted { grid-column: 3; grid-row: 1; justify-self: end; }
  .app-name { grid-column: 1 / 3; }
  .value-label { position: static; width: auto; height: auto; clip-path: none; color: var(--muted); display: block; font-size: 11px; margin-top: 2px; }
}
</style>
