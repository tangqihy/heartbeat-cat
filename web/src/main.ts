import '../../clients/windows/src/renderer/i18n/messages.js'
import '../../clients/windows/src/renderer/i18n/language.js'
import '../../clients/windows/src/renderer/branding/game-icons.css'
import { createApp } from 'vue'
import App from './App.vue'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { BarChart, CustomChart, LineChart, PieChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

use([BarChart, CustomChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, CanvasRenderer])

const app = createApp(App)
app.component('VChart', VChart)
app.mount('#app')
