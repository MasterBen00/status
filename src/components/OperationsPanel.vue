<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { INCIDENT_PHASES, type AdminMonitor, type IncidentPhase, type StatusPayload } from '../../shared/types'
import { ApiError, api } from '../lib/api'
import { formatDateTime } from '../lib/ui'
import MaintenanceList from './MaintenanceList.vue'

defineProps<{ monitors: AdminMonitor[] }>()
const emit = defineEmits<{ unauthorized: [] }>()
const operations = ref<StatusPayload | null>(null)
const busy = ref(false)
const feedback = ref('')
const error = ref('')
const incidentId = ref<number | ''>('')
const phase = ref<IncidentPhase>('investigating')
const update = ref('')
const monitorId = ref<number | ''>('')
const title = ref('')
const details = ref('')
const start = ref('')
const end = ref('')
const localTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const now = ref(Date.now())
const activeAndUpcoming = computed(() => (operations.value?.maintenance ?? []).filter((window) => window.cancelledAt == null && window.endsAt > now.value))

async function perform(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  feedback.value = ''
  try {
    await work()
    operations.value = await api.status()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) emit('unauthorized')
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

function postUpdate() {
  if (!incidentId.value) return
  const id = incidentId.value
  void perform(async () => {
    await api.postIncidentUpdate(id, phase.value, update.value)
    update.value = ''
    feedback.value = 'Incident update published.'
  })
}

function schedule() {
  if (!monitorId.value) return
  const id = monitorId.value
  void perform(async () => {
    await api.scheduleMaintenance({ monitorId: id, title: title.value, message: details.value || null,
      startsAt: new Date(start.value).getTime(), endsAt: new Date(end.value).getTime() })
    title.value = details.value = start.value = end.value = ''
    feedback.value = 'Maintenance window published.'
  })
}

function cancel(id: number) {
  void perform(async () => {
    await api.cancelMaintenance(id)
    feedback.value = 'Maintenance window updated.'
  })
}

let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  void perform(async () => {})
  clock = setInterval(() => { now.value = Date.now() }, 15_000)
})
onBeforeUnmount(() => clearInterval(clock))
</script>

<template>
  <section class="card overflow-hidden">
    <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-7">
      <h2 class="font-display text-xl font-semibold tracking-tight">Incidents and maintenance</h2>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="perform(async () => {})">Refresh</button>
    </header>
    <div class="grid gap-6 px-5 py-6 lg:grid-cols-2 sm:px-7">
      <form class="grid content-start gap-3" @submit.prevent="postUpdate">
        <h3 class="font-medium">Post an incident update</h3>
        <template v-if="operations?.incidents.length">
          <label class="text-sm text-muted">Incident
            <select v-model="incidentId" class="field mt-1" required>
              <option disabled value="">Choose an incident</option>
              <option v-for="i in operations.incidents" :key="i.id" :value="i.id">{{ i.monitorName }} · {{ formatDateTime(i.startedAt) }}{{ i.endedAt ? ' · Ended' : ' · Ongoing' }}</option>
            </select>
          </label>
          <label class="text-sm text-muted">Phase
            <select v-model="phase" class="field mt-1 capitalize"><option v-for="item in INCIDENT_PHASES" :key="item" :value="item">{{ item }}</option></select>
          </label>
          <label class="text-sm text-muted">Public message<textarea v-model="update" class="field mt-1" rows="3" required maxlength="2000" /></label>
          <button class="btn btn-primary btn-sm justify-self-start" :disabled="busy">Post update</button>
        </template>
        <p v-else class="text-sm text-muted">No detected incidents to update.</p>
      </form>

      <form class="grid content-start gap-3" @submit.prevent="schedule">
        <h3 class="font-medium">Schedule maintenance</h3>
        <label class="text-sm text-muted">Monitor
          <select v-model="monitorId" class="field mt-1" required><option disabled value="">Choose a monitor</option><option v-for="m in monitors" :key="m.id" :value="m.id">{{ m.name }}</option></select>
        </label>
        <label class="text-sm text-muted">Public title<input v-model="title" class="field mt-1" maxlength="120" required /></label>
        <label class="text-sm text-muted">Public details<textarea v-model="details" class="field mt-1" rows="2" maxlength="2000" /></label>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <label class="min-w-0 text-sm text-muted">Starts<input v-model="start" type="datetime-local" class="field mt-1" required /></label>
          <label class="min-w-0 text-sm text-muted">Ends<input v-model="end" type="datetime-local" class="field mt-1" required /></label>
        </div>
        <p class="text-xs text-faint">{{ localTimezone }} · Planned probes are excluded from uptime and alerts.</p>
        <button class="btn btn-primary btn-sm justify-self-start" :disabled="busy">Publish window</button>
      </form>
    </div>
    <p v-if="feedback" role="status" class="px-5 pb-3 text-sm text-ok sm:px-7">{{ feedback }}</p>
    <p v-if="error" role="alert" class="px-5 pb-3 text-sm text-danger sm:px-7">{{ error }}</p>
    <div v-if="activeAndUpcoming.length" class="border-t border-line">
      <h3 class="px-5 pt-4 font-medium sm:px-7">Active and upcoming windows</h3>
      <MaintenanceList :windows="activeAndUpcoming" :now="now" :busy="busy" manage @cancel="cancel" />
    </div>
  </section>
</template>
