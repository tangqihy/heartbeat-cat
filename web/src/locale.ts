import { ref } from 'vue'

type Params = Record<string, unknown>
declare global {
  interface Window {
    catI18n: {
      t: (id: string, args?: Params) => string
      msg: (id: string, args: Params) => string
      entry: (group: string, id: string, field: string, fallback: string) => string
    }
  }
}

const current = ref(document.documentElement.lang)
window.addEventListener('cat-locale-changed', () => {
  current.value = document.documentElement.lang
})
// Track locale changes for canvas labels and typed confirmations.
export function t(id: string, args?: Params) {
  void current.value
  return window.catI18n.t(id, args)
}
export const { msg, entry } = window.catI18n
