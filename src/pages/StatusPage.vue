<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { StatusPayload } from '../../shared/types'
import IncidentList from '../components/IncidentList.vue'
import MaintenanceList from '../components/MaintenanceList.vue'
import MonitorRow from '../components/MonitorRow.vue'
import { api } from '../lib/api'
import { OVERALL_LABEL, timeAgo } from '../lib/ui'

const REFRESH_MS = 60_000

const data = ref<StatusPayload | null>(null)
const error = ref<string | null>(null)
const loading = ref(true)
const now = ref(Date.now())

async function load() {
  try {
    data.value = await api.status()
    error.value = null
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
    now.value = Date.now()
  }
}

let refreshTimer: ReturnType<typeof setInterval> | undefined
let clockTimer: ReturnType<typeof setInterval> | undefined
const onVisible = () => {
  if (document.visibilityState === 'visible' && data.value && Date.now() - data.value.generatedAt > REFRESH_MS) load()
}
onMounted(() => {
  load()
  refreshTimer = setInterval(() => document.visibilityState === 'visible' && load(), REFRESH_MS)
  clockTimer = setInterval(() => (now.value = Date.now()), 15_000)
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  clearInterval(refreshTimer)
  clearInterval(clockTimer)
  document.removeEventListener('visibilitychange', onVisible)
})

const overall = computed(() => data.value?.overall ?? 'unknown')
const counts = computed(() => {
  const c = { up: 0, degraded: 0, down: 0 }
  for (const m of data.value?.monitors ?? []) if (!m.paused && m.state !== 'unknown' && (!m.maintenance || m.state !== 'up')) c[m.state]++
  return c
})
const ongoing = computed(() => data.value?.incidents.filter((i) => !i.endedAt) ?? [])

const tone = computed(
  () =>
    ({
      operational: { dot: 'bg-up', text: 'text-ok', glow: 'rgb(163 230 53 / 0.18)' },
      degraded: { dot: 'bg-degraded', text: 'text-warn', glow: 'rgb(245 158 11 / 0.2)' },
      outage: { dot: 'bg-down', text: 'text-danger', glow: 'rgb(251 113 133 / 0.22)' },
      maintenance: { dot: 'bg-signal', text: 'text-muted', glow: 'rgb(124 108 255 / 0.18)' },
      unknown: { dot: 'bg-faint', text: 'text-muted', glow: 'rgb(124 108 255 / 0.18)' },
    })[overall.value],
)
</script>

<template>
  <div class="space-y-6 sm:space-y-8">
    <!-- Banner -->
    <section class="card card-glow rise overflow-hidden px-6 py-7 sm:px-9 sm:py-9">
      <div
        class="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full blur-3xl"
        :style="{ background: tone.glow }"
        aria-hidden="true"
      />
      <p class="eyebrow">Current status</p>
      <div class="mt-3 flex items-center gap-4">
        <span class="relative flex size-4 shrink-0 sm:size-5">
          <span class="absolute inset-0 animate-ping rounded-full opacity-50" :class="tone.dot" />
          <span class="relative size-full rounded-full" :class="tone.dot" />
        </span>
        <h1 class="font-display text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
          <template v-if="loading && !data">Checking…</template>
          <template v-else-if="overall === 'operational'"><span class="text-gradient">All systems</span> operational</template>
          <template v-else>{{ OVERALL_LABEL[overall] }}</template>
        </h1>
      </div>
      <p v-if="data" class="mt-4 max-w-2xl text-muted">
        <template v-if="ongoing.length">
          {{ ongoing.map((i) => i.monitorName).join(', ') }}
          {{ ongoing.length === 1 ? 'is' : 'are' }} having trouble right now. We're on it.
        </template>
        <template v-else-if="overall === 'operational'">Every service responded normally on its last check.</template>
        <template v-else-if="overall === 'maintenance'">Services with scheduled work are listed below.</template>
        <template v-else>Live uptime of baniamin.com and its apps.</template>
      </p>
      <div v-if="data" class="mt-6 flex flex-wrap items-center gap-2">
        <span class="chip"><span class="size-1.5 rounded-full bg-up" />{{ counts.up }} up</span>
        <span v-if="counts.degraded" class="chip text-warn"><span class="size-1.5 rounded-full bg-degraded" />{{ counts.degraded }} degraded</span>
        <span v-if="counts.down" class="chip text-danger"><span class="size-1.5 rounded-full bg-down" />{{ counts.down }} down</span>
        <span class="chip !normal-case !tracking-normal sm:ml-auto">
          Updated {{ timeAgo(data.generatedAt, now) }} · auto-refresh 60 s
        </span>
      </div>
    </section>

    <p v-if="error" class="card px-6 py-4 text-sm text-danger" role="alert">
      Couldn't load the status ({{ error }}). Retrying automatically.
    </p>

    <section v-if="data?.maintenance?.length" class="card overflow-hidden" aria-labelledby="maintenance-heading">
      <header class="border-b border-line px-5 py-4 sm:px-7">
        <h2 id="maintenance-heading" class="font-display text-xl font-semibold tracking-tight">Maintenance</h2>
      </header>
      <MaintenanceList :windows="data.maintenance" :now="now" />
    </section>

    <!-- Monitors -->
    <section v-if="data" class="card rise overflow-visible" style="animation-delay: 60ms">
      <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-7">
        <div>
          <p class="eyebrow">Services</p>
          <h2 class="mt-1 font-display text-xl font-semibold tracking-tight">Uptime</h2>
        </div>
        <div class="hidden items-center gap-3 font-mono text-[0.625rem] tracking-[0.12em] text-faint uppercase sm:flex">
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-up" />Up</span>
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-degraded" />Degraded</span>
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-down" />Down</span>
          <span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-nodata" />No data</span>
        </div>
      </header>
      <div v-if="data.monitors.length" class="divide-y divide-line">
        <MonitorRow v-for="m in data.monitors" :key="m.id" :monitor="m" :now="now" />
      </div>
      <p v-else class="px-7 py-10 text-center text-muted">No monitors yet.</p>
    </section>

    <!-- Skeleton -->
    <section v-else-if="loading" class="card space-y-6 px-7 py-7" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="space-y-3">
        <div class="h-4 w-40 animate-pulse rounded-full bg-surface-2" />
        <div class="h-9 animate-pulse rounded-lg bg-surface-2" />
      </div>
    </section>

    <IncidentList v-if="data" class="rise" style="animation-delay: 120ms" :incidents="data.incidents" :now="now" />

    <p v-if="data" class="text-center font-mono text-[0.6875rem] text-faint">
      Uptime counts slow responses as available · days in {{ data.timezone }}
    </p>
  </div>
</template>
