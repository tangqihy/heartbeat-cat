<template>
  <ul class="word-cloud" aria-label="[[dashboard.appsByTimeSpent]]">
    <li translate="no" v-for="item in words" :key="item.app_name" :style="{ '--app-color': getAppColor(item.app_name) }">
      <span :style="{ fontSize: item.size + 'px' }">{{ item.app_name }}</span>
      <small>{{ formatDuration(item.total_duration) }}</small>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { formatDuration, getAppColor } from '../utils/colors'

const props = defineProps<{ items: Array<{ app_name: string; total_duration: number }> }>()

const words = computed(() => {
  const sorted = [...props.items].sort((a, b) => b.total_duration - a.total_duration).slice(0, 24)
  const largest = sorted[0]?.total_duration || 1
  return sorted.map(item => ({ ...item, size: 13 + Math.round(13 * Math.sqrt(item.total_duration / largest)) }))
})
</script>

<style scoped>
.word-cloud { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; list-style: none; padding: 20px 4px; }
li { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 4px 10px; max-width: 100%; padding: 8px 12px; border: 1px solid var(--border); border-left: 3px solid var(--app-color); border-radius: var(--panel-radius); overflow-wrap: anywhere; }
small { color: var(--muted); white-space: nowrap; }
</style>
