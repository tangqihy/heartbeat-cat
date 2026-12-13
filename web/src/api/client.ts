const BASE = '/api'
const KEY_STORAGE = 'heartbeat-cat.api-key'

export interface Device {
  id: string
  name: string
  type: string
  last_seen: number
  user_id: string | null
  profile_name: string | null
}

export interface UsageSummary {
  app_name: string
  total_duration: number
  total_keyboard: number
  total_mouse: number
}

export interface Session {
  device_id: string
  app_name: string
  app_title: string | null
  start_time: number
  end_time: number
  duration: number
  keyboard_events: number
  mouse_events: number
}

export type UsageMode = 'device_sum' | 'deduplicated'

export interface DayReport {
  summary: UsageSummary[]
  timeline: Session[]
  interaction_minutes: number | null
}

export interface WeeklyEntry extends UsageSummary {
  day_index: number
}

export interface AppCategoryMeta {
  name: string
  resource: string
  resource_name: string
  icon: string
  color: string
}

export interface AppClassification {
  app_name: string
  key: string
  category: string | null
  editable: boolean
  overridden: boolean
}

export interface WeeklyComparison {
  current: WeeklyEntry[]
  previous: WeeklyEntry[]
  interaction: { current: Array<number | null>; previous: Array<number | null> }
  applications: AppClassification[]
  categories: Record<string, AppCategoryMeta>
}

export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API error ${status}`)
  }
}

export function saveAccessKey(key: string): void {
  if (key) sessionStorage.setItem(KEY_STORAGE, key)
  else sessionStorage.removeItem(KEY_STORAGE)
}

async function response(path: string, options: RequestInit, override?: string, timeout = 10_000): Promise<Response> {
  const key = override ?? sessionStorage.getItem(KEY_STORAGE)
  const headers = new Headers(options.headers)
  if (key) headers.set('Authorization', `Bearer ${key}`)
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers,
    signal: AbortSignal.timeout(timeout),
  })
  if (!res.ok) {
    if (res.status === 401 && override === undefined) window.dispatchEvent(new Event('heartbeat-unauthorized'))
    throw new ApiError(res.status)
  }
  return res
}

async function request<T>(path: string, options: RequestInit, override?: string): Promise<T> {
  return (await response(path, options, override)).json() as Promise<T>
}

function get<T>(path: string, params: Record<string, string> = {}, override?: string): Promise<T> {
  const query = new URLSearchParams(params).toString()
  return request<T>(`${path}${query ? '?' + query : ''}`, {}, override)
}

const range = (start: number, end: number, deviceId?: string) => ({
  start: String(start), end: String(end), ...(deviceId ? { device_id: deviceId } : {}),
})

export type ActivityDeletion =
  | { device_id: string }
  | { start: number; end: number; first_date: string; last_date: string }

export interface ActivityDeletionResult {
  sessions: number
  snapshots: number
  minutes: number
}

export const api = {
  getDevices: (key?: string) => get<Device[]>('/devices', {}, key),
  downloadBackup: async () => (await response('/data/backup', {}, undefined, 60_000)).blob(),
  restoreBackup: async (file: File) => {
    await response('/data/restore', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Heartbeat-Confirm': 'restore' }, body: file,
    }, undefined, 60_000)
  },
  deleteActivity: async (scope: ActivityDeletion): Promise<ActivityDeletionResult> => (await response('/data/activity', {
    method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-Heartbeat-Confirm': 'delete' },
    body: JSON.stringify(scope),
  }, undefined, 60_000)).json(),
  getUsageSummary: (start: number, end: number, deviceId?: string) =>
    get<UsageSummary[]>('/usage/summary', range(start, end, deviceId)),
  getProfileUsageSummary: (start: number, end: number, userId: string) =>
    get<UsageSummary[]>('/usage/summary', { ...range(start, end), user_id: userId }),
  getTimeline: (start: number, end: number, deviceId?: string) =>
    get<Session[]>('/usage/timeline', range(start, end, deviceId)),
  getDayReport: (start: number, end: number, usageMode: UsageMode, deviceId?: string) =>
    get<DayReport>('/usage/day-report', { ...range(start, end, deviceId), usage_mode: usageMode }),
  getWeeklyComparison: (
    week: { bounds: number[]; previousBounds: number[]; until: number; previousUntil: number },
    usageMode: UsageMode,
    deviceId?: string,
  ) =>
    get<WeeklyComparison>('/usage/weekly-comparison', {
      day_bounds: week.bounds.join(','), previous_day_bounds: week.previousBounds.join(','),
      until: String(week.until), previous_until: String(week.previousUntil), usage_mode: usageMode,
      ...(deviceId ? { device_id: deviceId } : {}),
    }),
  setAppCategory: (appName: string, category: string | null) =>
    request<AppClassification>('/app-categories/override', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_name: appName, category }),
    }),

}

export interface CatalogAchievement {
  id: string
  name: string
  description: string
  icon: string
  pixel_icon?: string
  category: string
  condition: string
  reward_energy?: number
}

export interface UserAchievement extends Omit<CatalogAchievement, 'id' | 'condition'> {
  achievement_id: string
  unlocked_at: number
}

export interface LeaderboardEntry {
  user_id: string
  display_name: string
  cat_color: string
  keyboard_count: number
  mouse_count: number
}

export interface InputEntry {
  date: string
  keyboard_count: number
  mouse_count: number
}

export const getAchievementCatalog = () => get<CatalogAchievement[]>('/achievements/catalog')
export const getUserAchievements = (userId: string) => get<UserAchievement[]>('/achievements/user', { user_id: userId })
export const getAchievementProgress = (userId: string) =>
  get<Record<string, number>>('/achievements/progress', { user_id: userId })

export const getLeaderboardDaily = (userId: string, date?: string) =>
  get<LeaderboardEntry[]>('/leaderboard/daily', { user_id: userId, ...(date ? { date } : {}) })
export const getLeaderboardWeekly = (userId: string) => get<LeaderboardEntry[]>('/leaderboard/weekly', { user_id: userId })
export const getHeatmap = (userId: string) => get<InputEntry[]>('/stats/heatmap', { user_id: userId })
export const getInputTrend = (userId: string, days = 30) =>
  get<InputEntry[]>('/stats/input-trend', { user_id: userId, days: String(days) })

export interface ResourceInfo {
  order_crystal: number
  creation_shard: number
  passion_spark: number
  info_fragment: number
  social_spark: number
}

export interface CategoryIntensity {
  category: string
  apm: number
  focus_ratio: number
  diversity: number
  quality_bonus: number
}

export interface DailyResourceStat {
  category: string
  keyboard: number
  mouse: number
  duration: number
  resource_earned: number
}

export const getUserResources = (userId: string) =>
  get<{ resources: ResourceInfo }>('/user/resources', { user_id: userId })
export const getUserResourcesDaily = (userId: string, date?: string) =>
  get<{ date: string; stats: DailyResourceStat[] }>('/user/resources/daily', { user_id: userId, ...(date ? { date } : {}) })
export const getUserIntensity = (userId: string) =>
  get<{ metrics: CategoryIntensity[] }>('/user/intensity', { user_id: userId })
export const getAppCategories = () =>
  get<{ categories: Record<string, AppCategoryMeta>; mappings: Record<string, string> }>('/app-categories')
