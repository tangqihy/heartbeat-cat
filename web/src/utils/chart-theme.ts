import { ref } from 'vue'

const lightMode = window.matchMedia('(prefers-color-scheme: light)')
const isLight = ref(lightMode.matches)
lightMode.addEventListener('change', event => { isLight.value = event.matches })

export function chartTheme() {
  return isLight.value
    ? { axis: '#61584f', text: '#2c3544', grid: '#cbb89d', panel: '#fff6e7', sage: '#4f6947', coral: '#a4523c' }
    : { axis: '#c6bcaf', text: '#f6ead6', grid: '#4d5865', panel: '#2c3544', sage: '#b5c995', coral: '#f3a386' }
}
