<template>
  <div class="leaderboard-view">
    <p v-if="!userId" class="empty-msg">[[stats.enterUserIdForRankings]]</p>

    <template v-else>
      <div class="toolbar">
        <button
          :class="['tab-btn', { active: mode === 'daily' }]"
          @click="mode = 'daily'"
        >
          [[stats.today]]
        </button>
        <button
          :class="['tab-btn', { active: mode === 'weekly' }]"
          @click="mode = 'weekly'"
        >
          [[stats.week]]
        </button>
      </div>

      <div class="loading" v-if="loading">[[common.loading]]</div>
      <div class="error" v-else-if="error">{{ error }}</div>
      <div class="empty" v-else-if="!entries.length">[[friends.noRankingsYet]]</div>

      <div v-else class="leaderboard-list">
        <div
          v-for="(entry, idx) in entries"
          :key="entry.user_id"
          class="leaderboard-row"
        >
          <span :class="['rank', rankClass(idx + 1)]">{{ rankMedal(idx + 1) }}</span>
          <span class="dot" :style="{ background: entry.cat_color || '#666' }"></span>
          <span class="name">{{ entry.display_name || entry.user_id }}</span>
          <span class="stat"><img class="game-icon" :src="gameIcon('keyboard')" width="16" height="16" alt="[[common.keyboard]]"> {{ formatNum(entry.keyboard_count) }}</span>
          <span class="stat"><img class="game-icon" :src="gameIcon('mouse')" width="16" height="16" alt="[[common.mouse]]"> {{ formatNum(entry.mouse_count) }}</span>
          <span class="stat total">{{ formatNum(totalCount(entry)) }}</span>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { gameIcon } from '../utils/game-icons'
import { ref, watch } from 'vue'
import { getLeaderboardDaily, getLeaderboardWeekly, type LeaderboardEntry } from '../api/client'

const props = defineProps<{ userId: string }>()

const mode = ref<'daily' | 'weekly'>('daily')
const loading = ref(false)
const error = ref('')
const entries = ref<LeaderboardEntry[]>([])

function totalCount(e: LeaderboardEntry): number {
  return (e.keyboard_count ?? 0) + (e.mouse_count ?? 0)
}

function formatNum(n: number): string {
  return String(n ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function rankMedal(rank: number): string {
  if (rank === 1) return '🥇'
  if (rank === 2) return '🥈'
  if (rank === 3) return '🥉'
  return String(rank)
}

function rankClass(rank: number): string {
  if (rank === 1) return 'gold'
  if (rank === 2) return 'silver'
  if (rank === 3) return 'bronze'
  return ''
}

async function load(): Promise<void> {
  if (!props.userId.trim()) return
  loading.value = true
  error.value = ''
  try {
    if (mode.value === 'daily') {
      entries.value = await getLeaderboardDaily(props.userId)
    } else {
      entries.value = await getLeaderboardWeekly(props.userId)
    }
  } catch (e) {
    console.error(e)
    error.value = '[[stats.loadFailedCheckConnection]]'
    entries.value = []
  } finally {
    loading.value = false
  }
}

watch(
  [() => props.userId, mode],
  () => {
    if (props.userId.trim()) load()
    else entries.value = []
  },
  { immediate: true }
)
</script>

<style scoped>
.leaderboard-view { display: flex; flex-direction: column; gap: 20px; }

.empty-msg { color: var(--muted); font-size: 14px; padding: 24px 0; }

.toolbar { display: flex; gap: 8px; }
.tab-btn {
  background: var(--track);
  border: 1px solid var(--border);
  color: var(--muted);
  padding: 8px 16px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
}
.tab-btn:hover { background: var(--border); color: var(--text); }
.tab-btn.active { background: var(--raised); color: var(--text); border-color: var(--muted); }

.loading { color: var(--muted); text-align: center; padding: 40px; }
.error { color: var(--danger); text-align: center; padding: 40px; }
.empty { color: var(--muted); text-align: center; padding: 40px; font-size: 14px; }

.leaderboard-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--panel);
  border-radius: 8px;
  padding: 12px;
  border: 1px solid var(--border);
}

.leaderboard-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--raised);
  border-radius: 6px;
  border: 1px solid var(--track);
}

.rank {
  min-width: 28px;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted);
  text-align: center;
}
.rank.gold { color: #ffd700; }
.rank.silver { color: #c0c0c0; }
.rank.bronze { color: #cd7f32; }

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.name {
  flex: 1;
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat {
  font-size: 13px;
  color: var(--muted);
  min-width: 70px;
  text-align: right;
}
.stat.total { color: var(--accent); font-weight: 600; min-width: 80px; }
</style>
