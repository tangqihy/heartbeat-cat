import { dataRoot } from '../assets'
import { readFileSync } from 'fs'
import path from 'path'
import { stmts } from '../db/index'

export type AppCategory = 'office' | 'devtool' | 'game' | 'browser' | 'chat'
export type ResourceType = 'order_crystal' | 'creation_shard' | 'passion_spark' | 'info_fragment' | 'social_spark'

export interface CategoryMeta {
  name: string
  resource: ResourceType
  resource_name: string
  icon: string
  color: string
}

interface AppCategoriesConfig {
  categories: Record<AppCategory, CategoryMeta>
  mappings: Record<string, AppCategory>
  ai_activity_fallback: Record<string, AppCategory>
}

const configPath = path.resolve(dataRoot, 'app-categories.json')
const config: AppCategoriesConfig = JSON.parse(readFileSync(configPath, 'utf-8'))

const mappingEntries = Object.entries(config.mappings)
const LOCK_SCREEN_APPS = new Set(['screen locked', 'lock screen', 'loginwindow', 'logonui', 'lockapp'])

function appKey(appName: string): string {
  return appName.trim().toLowerCase()
}

export function isLockScreenApp(appName: string): boolean {
  return LOCK_SCREEN_APPS.has(appKey(appName))
}

function canEditCategory(appName: string): boolean {
  const key = appKey(appName)
  return !!key && key !== 'unknown' && !isLockScreenApp(appName)
}

function automaticCategory(key: string, aiActivityType?: string | null): AppCategory | null {
  if (Object.hasOwn(config.mappings, key)) return config.mappings[key]

  for (const [pattern, category] of mappingEntries) {
    if (key.startsWith(pattern) || key.includes(pattern)) return category
  }

  if (aiActivityType && Object.hasOwn(config.ai_activity_fallback, aiActivityType)) {
    return config.ai_activity_fallback[aiActivityType]
  }

  return null
}

function categoryOverride(key: string): { category: AppCategory | null } | undefined {
  return stmts.getCategoryOverride.get({ app_key: key }) as { category: AppCategory | null } | undefined
}

export function categorizeApp(appName: string, aiActivityType?: string | null): AppCategory | null {
  if (!canEditCategory(appName)) return null
  const key = appKey(appName)
  const override = categoryOverride(key)
  return override ? override.category : automaticCategory(key, aiActivityType)
}

export function describeAppCategory(appName: string) {
  const key = appKey(appName)
  const editable = canEditCategory(appName)
  const override = editable ? categoryOverride(key) : undefined
  const category = override ? override.category : editable ? automaticCategory(key) : null
  return { app_name: appName, key, editable, category, overridden: override !== undefined }
}

export function updateAppCategory(appName: string, category: AppCategory | null | 'auto') {
  if (!canEditCategory(appName)) return null
  const app_key = appKey(appName)
  if (category === 'auto') stmts.deleteCategoryOverride.run({ app_key })
  else stmts.setCategoryOverride.run({ app_key, category })
  return describeAppCategory(appName)
}

export function getCategoryMeta(category: AppCategory): CategoryMeta {
  return config.categories[category]
}

export function getResourceType(category: AppCategory): ResourceType {
  return config.categories[category].resource
}

export function getAllCategories(): Record<AppCategory, CategoryMeta> {
  return config.categories
}

export const ALL_RESOURCE_TYPES: ResourceType[] = [
  'order_crystal', 'creation_shard', 'passion_spark', 'info_fragment', 'social_spark',
]

export const CATEGORY_TO_RESOURCE: Record<AppCategory, ResourceType> = {
  office: 'order_crystal',
  devtool: 'creation_shard',
  game: 'passion_spark',
  browser: 'info_fragment',
  chat: 'social_spark',
}

export function getFullConfig(): AppCategoriesConfig {
  return config
}
