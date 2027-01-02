<template>
  <div class="data-management">
    <section class="panel data-card" aria-labelledby="backup-title">
      <h2 id="backup-title">[[backup.backupRestore]]</h2>
      <p>{{ msg('backup.contents', { storage }) }}</p>
      <p>[[backup.backupsMayIncludeWindowTitlesScreenshot]]</p>
      <div class="actions">
        <button class="primary" type="button" :disabled="busy" @click="download">{{ msg('backup.export', { storage }) }}</button>
        <button class="secondary" type="button" :disabled="busy" @click="fileInput?.click()">[[backup.restoreFromFile]]</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="chooseBackup">
      </div>
    </section>

    <section class="panel data-card" aria-labelledby="delete-title">
      <h2 id="delete-title">[[backup.deleteActivity]]</h2>
      <p>[[backup.removeAppTimeInteractionsScreenshotDescriptions]]</p>
      <fieldset :disabled="busy">
        <legend>[[backup.scope]]</legend>
        <label><input v-model="scope" type="radio" value="device"> [[backup.byDevice]]</label>
        <label><input v-model="scope" type="radio" value="date"> [[backup.byDate]]</label>
      </fieldset>
      <label v-if="scope === 'device'" class="field">
        [[dashboard.devices]]
        <select v-model="deviceId" :disabled="busy || !devices.length">
          <option value="" disabled>[[backup.chooseDevice]]</option>
          <option translate="no" v-for="device in devices" :key="device.id" :value="device.id">{{ deviceLabel(device) }}</option>
        </select>
      </label>
      <p v-if="scope === 'device'">[[backup.sharedProfilesRetainLegacyDailyInput]]</p>
      <template v-else>
        <div class="date-range">
          <label class="field">[[backup.startDate]]<input v-model="firstDate" type="date" :max="lastDate || today" :disabled="busy"></label>
          <label class="field">[[backup.endDate]]<input v-model="lastDate" type="date" :min="firstDate" :max="today" :disabled="busy"></label>
        </div>
        <p>{{ msg('backup.range', { timezone }) }}</p>
      </template>
      <button class="secondary danger" type="button" :disabled="busy || !selection" @click="confirmDeletion">[[backup.deleteRecords]]</button>
    </section>
    <p v-if="status" :class="{ notice: error }" :role="error ? 'alert' : 'status'">{{ status }}</p>

    <dialog ref="dialog" aria-labelledby="confirm-title" @cancel.prevent="cancel">
      <form v-if="operation" @submit.prevent="execute">
        <h2 id="confirm-title">{{ operation.kind === 'restore' ? '[[dashboard.restoreBackup]]' : '[[dashboard.permanentlyDeleteActivity]]' }}</h2>
        <p :translate="operation.kind === 'restore' ? 'no' : 'yes'">{{ operation.summary }}</p>
        <p v-if="operation.kind === 'restore'">{{ msg('backup.restoreWarning', { storage }) }}</p>
        <p v-else>[[backup.onlyPreviousBackupCanUndoDeletion]]</p>
        <label class="field">{{ msg('backup.confirmation', { word: confirmationWord }) }}<input ref="confirmationInput" v-model="confirmation" :disabled="busy" autocomplete="off"></label>
        <p v-if="dialogError" class="notice" role="alert">{{ dialogError }}</p>
        <div class="actions">
          <button class="secondary" type="button" :disabled="busy" @click="cancel">[[common.cancel]]</button>
          <button class="primary" type="submit" :disabled="busy || confirmation.trim() !== confirmationWord">{{ busy ? '[[dashboard.working]]' : confirmationWord }}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { t, msg } from '../locale'
import { computed, nextTick, ref } from 'vue'
import { api, ApiError, type ActivityDeletion, type Device } from '../api/client'
import { localDateKey } from '../utils/usage-export'

const storage = window.location.protocol === 'heartbeat:' ? '[[backup.local]]' : '[[backup.server]]'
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
const confirmationWord = computed(() => t(operation.value?.kind === 'restore' ? '[[common.restore]]' : '[[common.delete]]'))

const selection = computed(() => {
  if (scope.value === 'device') {
    const device = props.devices.find(row => row.id === deviceId.value)
    return device && { scope: { device_id: device.id }, summary: msg('backup.deleteDevice', { device: deviceLabel(device) }) }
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
    summary: msg('backup.deleteRange', { first, last, zone: props.timezone }),
  }
})

function deviceLabel(device: Device) {
  const label = `${device.name} · ${device.type}`
  return props.devices.some(other => other.id !== device.id && other.name === device.name && other.type === device.type)
    ? `${label} · ${device.id}` : label
}

async function download() {
  busy.value = true
  status.value = '[[backup.creatingBackup]]'
  error.value = false
  try {
    const url = URL.createObjectURL(await api.downloadBackup())
    const link = document.createElement('a')
    link.href = url
    link.download = `heartbeat-cat-${today}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    status.value = '[[backup.backupReadyCheckSaveLocation]]'
  } catch (err) {
    error.value = true
    status.value = err instanceof ApiError && err.status === 413 ? '[[backup.over64MibUseSqliteBackup]]' : '[[backup.downloadFailed]]'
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
    status.value = '[[backup.chooseBackupUp64Mib]]'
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
      status.value = '[[backup.backupRestored]]'
    } else {
      const result = await api.deleteActivity(next.scope)
      status.value = msg('backup.deleted', { sessions: result.sessions, screenshots: result.snapshots, minutes: result.minutes })
    }
    error.value = false
    dialog.value?.close()
    operation.value = undefined
    emit('changed')
  } catch (err) {
    dialogError.value = err instanceof ApiError && err.status === 400 && next.kind === 'restore'
      ? '[[backup.invalidOrIncompatibleBackup]]'
      : '[[backup.resultUnknownRefreshCheckBeforeRetrying]]'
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
