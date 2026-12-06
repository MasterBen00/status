<script setup lang="ts">
import type { MaintenanceWindow } from '../../shared/types'
import { formatDateTime, maintenanceLabel } from '../lib/ui'

defineProps<{ windows: MaintenanceWindow[]; now: number; manage?: boolean; busy?: boolean }>()
defineEmits<{ cancel: [id: number] }>()
</script>

<template>
  <ol v-if="windows.length" class="divide-y divide-line">
    <li v-for="window in windows" :key="window.id" class="flex flex-wrap items-start justify-between gap-3 px-5 py-4 sm:px-7">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 class="font-medium break-words">{{ window.title }}</h3>
          <span class="chip">{{ maintenanceLabel(window, now) }}</span>
        </div>
        <p class="mt-1 text-sm text-muted">{{ window.monitorName }}</p>
        <p class="mt-1 font-mono text-xs text-faint">{{ formatDateTime(window.startsAt) }} → {{ formatDateTime(window.cancelledAt != null && window.cancelledAt > window.startsAt ? window.cancelledAt : window.endsAt) }} · local time</p>
        <p v-if="window.message" class="mt-1 whitespace-pre-wrap break-words text-sm text-muted">{{ window.message }}</p>
      </div>
      <button v-if="manage && window.cancelledAt == null && now < window.endsAt" type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="$emit('cancel', window.id)">
        {{ now < window.startsAt ? 'Cancel window' : 'End window' }}
      </button>
    </li>
  </ol>
  <p v-else class="px-5 py-4 text-sm text-muted sm:px-7">No maintenance windows.</p>
</template>
