<script setup lang="ts">
import type { PublicIncident } from '../../shared/types'
import { formatDuration } from '../../shared/format'
import { STATE_BG, STATE_TEXT, formatDateTime } from '../lib/ui'

defineProps<{ incidents: PublicIncident[]; now: number }>()
</script>

<template>
  <section id="incidents" class="card overflow-hidden">
    <header class="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-7">
      <div>
        <p class="eyebrow">History</p>
        <h2 class="mt-1 font-display text-xl font-semibold tracking-tight">Incidents</h2>
      </div>
      <div class="flex items-center gap-2">
        <span class="chip">{{ incidents.length ? `Last ${incidents.length}` : 'None' }}</span>
        <a href="/api/incidents.rss" class="btn btn-ghost btn-sm" aria-label="Subscribe to incidents by RSS">RSS</a>
      </div>
    </header>

    <div v-if="!incidents.length" class="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span class="grid size-11 place-items-center rounded-full bg-surface-2 text-ok">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      </span>
      <p class="font-medium">No incidents recorded</p>
      <p class="text-sm text-muted">Downtime and slowdowns show up here automatically.</p>
    </div>

    <ol v-else class="divide-y divide-line">
      <li v-for="i in incidents" :key="i.id" class="flex gap-4 px-5 py-4 sm:px-7">
        <span class="mt-1.5 size-2.5 shrink-0 rounded-full" :class="STATE_BG[i.severity]" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="font-medium">{{ i.monitorName }}</span>
            <span class="font-mono text-[0.6875rem] tracking-[0.1em] uppercase" :class="STATE_TEXT[i.severity]">
              {{ i.severity === 'down' ? 'Outage' : 'Degraded' }}
            </span>
            <span v-if="!i.endedAt" class="chip !border-transparent !py-0.5 text-danger" :class="i.severity === 'degraded' ? '!text-warn' : ''">
              Ongoing
            </span>
          </div>
          <p v-if="i.cause" class="mt-1 text-sm break-words text-muted">{{ i.cause }}</p>
          <p class="mt-1.5 font-mono text-xs text-faint">
            {{ formatDateTime(i.startedAt) }}
            <template v-if="i.endedAt"> → {{ formatDateTime(i.endedAt) }}</template>
            · {{ i.endedAt ? 'lasted' : 'for' }} {{ formatDuration(i.endedAt ? i.durationMs : now - i.startedAt) }}
          </p>
          <ol v-if="i.updates?.length" class="mt-3 space-y-3 border-l border-line pl-3" aria-label="Incident updates">
            <li v-for="update in i.updates" :key="update.id">
              <p class="flex flex-wrap gap-x-2 font-mono text-xs text-faint"><span class="font-semibold text-muted capitalize">{{ update.phase }}</span><time :datetime="new Date(update.postedAt).toISOString()">{{ formatDateTime(update.postedAt) }}</time></p>
              <p class="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{{ update.message }}</p>
            </li>
          </ol>
        </div>
      </li>
    </ol>
  </section>
</template>
