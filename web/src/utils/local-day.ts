import { onMounted, onUnmounted, shallowRef } from 'vue'

export function shiftDay(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

export function useLocalDay() {
  const day = shallowRef(shiftDay(new Date(), 0))
  let timer: ReturnType<typeof setTimeout> | undefined

  function refresh() {
    clearTimeout(timer)
    const now = new Date()
    const start = shiftDay(now, 0)
    if (start.getTime() !== day.value.getTime()) day.value = start
    timer = setTimeout(refresh, Math.max(1, shiftDay(now, 1).getTime() - now.getTime()))
  }

  onMounted(() => {
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
  })
  onUnmounted(() => {
    clearTimeout(timer)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  })
  return day
}
