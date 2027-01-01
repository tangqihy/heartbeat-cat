<template>
  <div class="data-management">
    <section class="panel data-card" aria-labelledby="backup-title">
      <h2 id="backup-title">备份与恢复</h2>
      <p>备份包含{{ storage }}的设备、活动记录、猫咪档案、衣柜和成就。桌面本机设置、生成的猫咪图片和 API 密钥不在备份内。</p>
      <p>备份文件可能包含窗口标题和截图描述，请妥善保存。</p>
      <div class="actions">
        <button class="primary" type="button" :disabled="busy" @click="download">导出{{ storage }}备份</button>
        <button class="secondary" type="button" :disabled="busy" @click="fileInput?.click()">选择备份恢复…</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="chooseBackup">
      </div>
    </section>

    <section class="panel data-card" aria-labelledby="delete-title">
      <h2 id="delete-title">删除活动记录</h2>
      <p>删除前台停留、交互分钟和截图描述。设备和已获得的装扮、成就会保留。</p>
      <fieldset :disabled="busy">
        <legend>删除范围</legend>
        <label><input v-model="scope" type="radio" value="device"> 按设备</label>
        <label><input v-model="scope" type="radio" value="date"> 按日期</label>
      </fieldset>
      <label v-if="scope === 'device'" class="field">
        设备
        <select v-model="deviceId" :disabled="busy || !devices.length">
          <option value="" disabled>选择设备</option>
          <option v-for="device in devices" :key="device.id" :value="device.id">{{ deviceLabel(device) }}</option>
        </select>
      </label>
      <p v-if="scope === 'device'">多台设备共用一个猫咪档案时，旧版每日键鼠和资源汇总会保留。</p>
      <template v-else>
        <div class="date-range">
          <label class="field">开始日期<input v-model="firstDate" type="date" :max="lastDate || today" :disabled="busy"></label>
          <label class="field">结束日期<input v-model="lastDate" type="date" :min="firstDate" :max="today" :disabled="busy"></label>
        </div>
        <p>包含首尾日期，按当前时区 {{ timezone }} 计算，适用于所有设备。</p>
      </template>
      <button class="secondary danger" type="button" :disabled="busy || !selection" @click="confirmDeletion">删除记录…</button>
    </section>
    <p v-if="status" :class="{ notice: error }" :role="error ? 'alert' : 'status'">{{ status }}</p>

    <dialog ref="dialog" aria-labelledby="confirm-title" @cancel.prevent="cancel">
      <form v-if="operation" @submit.prevent="execute">
        <h2 id="confirm-title">{{ operation.kind === 'restore' ? '恢复备份' : '永久删除活动记录' }}</h2>
        <p>{{ operation.summary }}</p>
        <p v-if="operation.kind === 'restore'">恢复会替换{{ storage }}现有数据。请先下载一份当前备份，以便回退。</p>
        <p v-else>删除后只能通过恢复先前的备份找回记录。跨日期的活动区间会保留范围外的停留时长。</p>
        <label class="field">输入「{{ confirmationWord }}」确认<input ref="confirmationInput" v-model="confirmation" :disabled="busy" autocomplete="off"></label>
        <p v-if="dialogError" class="notice" role="alert">{{ dialogError }}</p>
        <div class="actions">
          <button class="secondary" type="button" :disabled="busy" @click="cancel">取消</button>
          <button class="primary" type="submit" :disabled="busy || confirmation.trim() !== confirmationWord">{{ busy ? '正在处理…' : confirmationWord }}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { api, ApiError, type ActivityDeletion, type Device } from '../api/client'
import { localDateKey } from '../utils/usage-export'

const storage = window.location.protocol === 'heartbeat:' ? '本机' : '服务器'
const props = defineProps<{ devices: Device[]; timezone: string }>()
const emit = defineEmits<{ changed: [] }>()
const today = localDateKey(Date.now() / 1000)
const scope = ref<'device' | 'date'>('device')
const deviceId = ref('')
const firstDate = ref(today)
const lastDate = ref(today)
const fileInput = ref<HTMLInputElement>()
const dialog = ref<HTMLDialogElement>()
const confirmationInput = ref<HTMLInputElement>()
const confirmation = ref('')
const busy = ref(false)
const status = ref('')
const error = ref(false)
const dialogError = ref('')
type Operation = { kind: 'restore'; file: File; summary: string } | { kind: 'delete'; scope: ActivityDeletion; summary: string }
const operation = ref<Operation>()
const confirmationWord = computed(() => operation.value?.kind === 'restore' ? '恢复' : '删除')

const selection = computed(() => {
  if (scope.value === 'device') {
    const device = props.devices.find(row => row.id === deviceId.value)
    return device && { scope: { device_id: device.id }, summary: `删除「${deviceLabel(device)}」现有的活动记录。` }
  }
  const first = firstDate.value
  const last = lastDate.value
  if (!first || !last || first > last || last > today) return
  const start = new Date(`${first}T00:00:00`)
  const end = new Date(`${last}T00:00:00`)
  end.setDate(end.getDate() + 1)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return
  return {
    scope: { start: start.getTime() / 1000, end: end.getTime() / 1000, first_date: first, last_date: last },
    summary: `删除 ${first} 至 ${last}（${props.timezone}）所有设备的活动记录。`,
  }
})

function deviceLabel(device: Device) {
  const label = `${device.name} · ${device.type}`
  return props.devices.some(other => other.id !== device.id && other.name === device.name && other.type === device.type)
    ? `${label} · ${device.id}` : label
}

async function download() {
  busy.value = true
  status.value = '正在生成备份…'
  error.value = false
  try {
    const url = URL.createObjectURL(await api.downloadBackup())
    const link = document.createElement('a')
    link.href = url
    link.download = `heartbeat-cat-${today}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    status.value = '已生成备份文件，请确认保存位置。'
  } catch (err) {
    error.value = true
    status.value = err instanceof ApiError && err.status === 413 ? '备份超过 64 MiB，请使用 SQLite 备份数据库。' : '无法下载备份，请重试。'
  } finally {
    busy.value = false
  }
}

function chooseBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  if (file.size > 64 * 1024 * 1024) {
    error.value = true
    status.value = '请选择 64 MiB 以内的备份文件。'
    return
  }
  void confirm({ kind: 'restore', file, summary: file.name })
}

function confirmDeletion() {
  if (selection.value) void confirm({ kind: 'delete', ...selection.value })
}

async function confirm(next: Operation) {
  operation.value = next
  confirmation.value = ''
  dialogError.value = ''
  status.value = ''
  await nextTick()
  dialog.value?.showModal()
  confirmationInput.value?.focus()
}

function cancel() {
  if (busy.value) return
  dialog.value?.close()
  operation.value = undefined
}

async function execute() {
  const next = operation.value
  if (!next || busy.value || confirmation.value.trim() !== confirmationWord.value) return
  busy.value = true
  dialogError.value = ''
  try {
    if (next.kind === 'restore') {
      await api.restoreBackup(next.file)
      status.value = '已恢复备份。'
    } else {
      const result = await api.deleteActivity(next.scope)
      status.value = `已处理 ${result.sessions} 段活动，删除 ${result.snapshots} 条截图描述和 ${result.minutes} 条分钟记录。`
    }
    error.value = false
    dialog.value?.close()
    operation.value = undefined
    emit('changed')
  } catch (err) {
    dialogError.value = err instanceof ApiError && err.status === 400 && next.kind === 'restore'
      ? '备份格式无效或与当前版本不兼容。'
      : '操作未能确认，请刷新页面核对后再重试。'
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.data-management { max-width: 780px; display: grid; gap: 16px; }
.data-card, form { display: grid; gap: 12px; padding: clamp(16px, 4vw, 24px); }
p { color: var(--muted); line-height: 1.6; overflow-wrap: anywhere; }
.actions, fieldset, .date-range { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
fieldset { border: 0; }
legend { margin-bottom: 6px; }
input[type='radio'] { min-height: 0; accent-color: var(--accent); }
.field { display: grid; gap: 6px; max-width: 100%; }
.field select { width: min(100%, 360px); }
.danger { color: var(--danger); justify-self: start; }
dialog { margin: auto; width: min(460px, calc(100% - 32px)); color: var(--text); background: var(--panel); border: 1px solid var(--border); border-radius: var(--panel-radius); }
dialog::backdrop { background: #0009; }
</style>
