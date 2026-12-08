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

export interface WeeklyEntry extends UsageSummary {
  day_index: number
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

async function get<T>(path: string, params: Record<string, string> = {}, override?: string): Promise<T> {
  const query = new URLSearchParams(params).toString()
  const key = override ?? sessionStorage.getItem(KEY_STORAGE)
  const res = await fetch(`${BASE}${path}${query ? '?' + query : ''}`, {
    headers: key ? { Authorization: `Bearer ${key}` } : undefined,
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    if (res.status === 401 && override === undefined) window.dispatchEvent(new Event('heartbeat-unauthorized'))
    throw new ApiError(res.status)
  }
  return res.json() as Promise<T>
}

const range = (start: number, end: number, deviceId?: string) => ({
  start: String(start), end: String(end), ...(deviceId ? { device_id: deviceId } : {}),
})

export const api = {
  getDevices: (key?: string) => get<Device[]>('/devices', {}, key),
  getUsageSummary: (start: number, end: number, deviceId?: string) =>
    get<UsageSummary[]>('/usage/summary', range(start, end, deviceId)),
  getProfileUsageSummary: (start: number, end: number, userId: string) =>
    get<UsageSummary[]>('/usage/summary', { ...range(start, end), user_id: userId }),
  getTimeline: (start: number, end: number, deviceId?: string) =>
    get<Session[]>('/usage/timeline', range(start, end, deviceId)),
  getWeeklyUsage: (bounds: number[], deviceId?: string) =>
    get<WeeklyEntry[]>('/usage/weekly', {
      week_start: String(bounds[0]), day_bounds: bounds.join(','),
      ...(deviceId ? { device_id: deviceId } : {}),
    }),
}

export interface CatalogAchievement {
  id: string
  name: string
  description: string
  icon: string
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
  get<{ categories: Record<string, { name: string; resource: string; resource_name: string; icon: string; color: string }>; mappings: Record<string, string> }>('/app-categories')
