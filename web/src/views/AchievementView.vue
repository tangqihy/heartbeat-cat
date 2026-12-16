<template>
  <div class="achievement-view">
    <p v-if="!userId" class="empty-msg">请输入 User ID 以查看成就</p>

    <template v-else>
      <div class="loading" v-if="loading">加载中…</div>
      <div class="error" v-else-if="error">{{ error }} <button class="secondary" @click="load">重试</button></div>

      <template v-else>
        <div class="collection panel">
          <div>
            <h2>已解锁 {{ unlockedCount }} / {{ achievementList.length }}</h2>
            <progress aria-label="成就收集进度" :value="unlockedCount" :max="achievementList.length || 1"></progress>
          </div>
          <div role="group" aria-label="按解锁状态筛选">
            <button v-for="item in filters" :key="item" class="secondary" :aria-pressed="filter === item" @click="filter = item">{{ item }}</button>
          </div>
        </div>
        <p v-if="!visible.length" class="empty-msg" role="status">{{ !achievementList.length ? '暂无成就' : filter === '未解锁' ? '全部成就已解锁！' : '还没有解锁成就，去看看下一个目标吧。' }}</p>
        <div v-else class="achievement-grid">
          <div
            v-for="ach in visible"
            :key="ach.id"
            :class="['card', { unlocked: ach.unlocked, locked: !ach.unlocked }]"
          >
            <div class="icon">
              <img v-if="ach.pixelIcon" :src="ach.pixelIcon" width="48" height="48" alt="" />
              <span v-else class="icon-fallback" aria-hidden="true"></span>
            </div>
            <h3 class="name">{{ ach.name }}</h3>
            <p class="desc">{{ ach.description }}</p>
            <span class="badge">{{ categoryLabel(ach.category) }}</span>
            <p v-if="ach.unlocked && ach.unlocked_at" class="unlock-date">
              解锁于 {{ formatDate(ach.unlocked_at) }}
            </p>
            <div v-else-if="ach.target != null && ach.target > 0" class="progress-wrap">
              <div class="progress-bar">
                <div class="progress-fill" :style="{ width: progressPct(ach) + '%' }"></div>
              </div>
              <span class="progress-text">{{ ach.progress }} / {{ ach.target }}</span>
            </div>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { getAchievementCatalog, getUserAchievements, getAchievementProgress, type CatalogAchievement, type UserAchievement } from '../api/client'

interface AchievementWithMeta {
  id: string
  name: string
  description: string
  pixelIcon?: string
  category: string
  unlocked: boolean
  unlocked_at?: number
  progress?: number
  target?: number
}

const props = defineProps<{ userId: string }>()

const loading = ref(false)
const error = ref('')
const catalog = ref<CatalogAchievement[]>([])
const userAch = ref<UserAchievement[]>([])
const progress = ref<Record<string, number>>({})

const CATEGORY_LABELS: Record<string, string> = {
  milestone: '里程碑',
  streak: '连续',
  collection: '收集',
  social: '社交',
}

function categoryLabel(cat: string): string {
  return CATEGORY_LABELS[cat] || cat || '成就'
}

function formatDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

function parseCondition(condStr: string): { type: string; target?: number; category?: string } | null {
  try {
    return JSON.parse(condStr)
  } catch {
    return null
  }
}

function getProgressForCondition(
  cond: { type: string; target?: number; category?: string }
): { progress: number; target?: number } {
  const values = progress.value
  const collection = cond.type === 'complete_category'
  const count = values[collection ? `owned_${cond.category}` : cond.type]
  const target = collection ? values[`total_items_${cond.category}`] : cond.target
  // Older servers omit some progress counters. Avoid displaying a false zero.
  return typeof count === 'number' ? { progress: count, target } : { progress: 0 }
}

function progressPct(ach: AchievementWithMeta): number {
  if (!ach.target || ach.target <= 0) return 0
  const prog = ach.progress ?? 0
  return Math.min(100, (prog / ach.target) * 100)
}

const achievementList = computed(() => {
  const unlockedMap = new Map<string, number>()
  for (const u of userAch.value) {
    unlockedMap.set(u.achievement_id, u.unlocked_at)
  }

  return catalog.value.map((c) => {
    const unlockedAt = unlockedMap.get(c.id)
    const cond = parseCondition(c.condition || '{}')
    const { progress: prog, target } = cond ? getProgressForCondition(cond) : { progress: 0 }

    return {
      id: c.id,
      name: c.name,
      description: c.description,
      pixelIcon: /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(c.pixel_icon ?? '') ? c.pixel_icon : undefined,
      category: c.category,
      unlocked: !!unlockedAt,
      unlocked_at: unlockedAt,
      progress: prog,
      target,
    } as AchievementWithMeta
  })
})

const filters = ['全部', '已解锁', '未解锁'] as const
const filter = ref<typeof filters[number]>('全部')
const unlockedCount = computed(() => achievementList.value.filter(item => item.unlocked).length)
const visible = computed(() => {
  if (filter.value === '全部') return achievementList.value
  const unlocked = filter.value === '已解锁'
  return achievementList.value.filter(item => item.unlocked === unlocked)
    .sort((a, b) => unlocked ? (b.unlocked_at ?? 0) - (a.unlocked_at ?? 0) : progressPct(b) - progressPct(a))
})

async function load(): Promise<void> {
  if (!props.userId.trim()) return
  loading.value = true
  error.value = ''
  try {
    const [cat, user, prog] = await Promise.all([
      getAchievementCatalog(),
      getUserAchievements(props.userId),
      getAchievementProgress(props.userId),
    ])
    catalog.value = cat
    userAch.value = user
    progress.value = prog
  } catch (e) {
    console.error(e)
    error.value = '加载失败，请检查服务器连接'
    catalog.value = []
    userAch.value = []
    progress.value = {}
  } finally {
    loading.value = false
  }
}

watch(
  () => props.userId,
  () => {
    if (props.userId.trim()) load()
    else {
      catalog.value = []
      userAch.value = []
      progress.value = {}
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.achievement-view {
  min-height: 200px;
}

.empty-msg { color: var(--muted); font-size: 14px; padding: 24px 0; }
.loading { color: var(--muted); text-align: center; padding: 40px; }
.error { color: var(--danger); text-align: center; padding: 40px; }

.collection { display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 18px; margin-bottom: 16px; }
.collection progress { width: min(240px, 60vw); margin-top: 8px; accent-color: var(--sage); }
.collection [role=group] { display: flex; gap: 4px; }
.collection button { padding-inline: 10px; }
.collection button[aria-pressed=true] { color: var(--action-ink); background: var(--action); border-color: var(--action); }
.achievement-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}

.card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--panel-radius);
  padding: 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  color: var(--text);
}

.card.unlocked {
  border-color: var(--gold);
  box-shadow: inset 0 2px var(--gold);
}

.card.locked .icon { filter: saturate(.6); }
.card.locked {
  border-color: var(--border);
}

.icon {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  margin-bottom: 10px;
}
.icon img { display: block; image-rendering: pixelated; }
.icon-fallback {
  width: 30px;
  height: 30px;
  background: var(--gold);
  clip-path: polygon(25% 0, 75% 0, 100% 25%, 100% 75%, 75% 100%, 25% 100%, 0 75%, 0 25%);
}

.name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  margin: 0 0 4px 0;
}

.desc {
  font-size: 12px;
  color: var(--muted);
  margin: 0 0 8px 0;
  line-height: 1.4;
}

.badge {
  font-size: 10px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--raised);
  color: var(--text);
  margin-bottom: 6px;
}

.unlock-date {
  font-size: 11px;
  color: var(--gold);
  margin: 0;
}

.progress-wrap {
  width: 100%;
  margin-top: 4px;
}

.progress-bar {
  height: 6px;
  background: var(--border);
  border-radius: 3px;
  overflow: hidden;
  margin-bottom: 4px;
}

.progress-fill {
  height: 100%;
  background: var(--accent);
  border-radius: 3px;
  transition: width 0.3s ease;
}

.progress-text {
  font-size: 11px;
  color: var(--muted);
}
</style>
