<script setup lang="ts">
import type { PublicMonitor } from '../../shared/types'
import { formatMs, formatUptime } from '../../shared/format'
import { STATE_BG, STATE_LABEL, STATE_TEXT, timeAgo } from '../lib/ui'
import DayBars from './DayBars.vue'
import Sparkline from './Sparkline.vue'

defineProps<{ monitor: PublicMonitor; now: number }>()
</script>

<template>
  <article class="px-5 py-5 sm:px-7 sm:py-6">
    <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div class="flex min-w-0 items-center gap-3">
        <span class="relative flex size-2.5 shrink-0" :class="STATE_TEXT[monitor.paused ? 'unknown' : monitor.state]">
          <span
            v-if="monitor.state === 'down' || monitor.state === 'degraded'"
            class="absolute inset-0 animate-ping rounded-full opacity-60"
            :class="STATE_BG[monitor.state]"
          />
          <span class="relative size-2.5 rounded-full" :class="STATE_BG[monitor.paused ? 'unknown' : monitor.state]" />
        </span>
        <div class="min-w-0">
          <h3 class="truncate font-display text-base font-semibold tracking-tight sm:text-lg">{{ monitor.name }}</h3>
          <a
            :href="monitor.url"
            target="_blank"
            rel="noopener"
            class="block truncate font-mono text-xs text-faint transition-colors hover:text-muted"
          >{{ monitor.host }}</a>
        </div>
      </div>

      <div class="flex items-center gap-4 sm:gap-6">
        <dl class="flex gap-4 font-mono text-xs sm:gap-5">
          <div v-for="(label, key) in { d1: '24h', d7: '7d', d30: '30d' }" :key="key" class="text-right">
            <dt class="text-[0.625rem] tracking-[0.12em] text-faint uppercase">{{ label }}</dt>
            <dd class="mt-0.5 text-sm text-fg tabular-nums">{{ formatUptime(monitor.uptime[key]) }}</dd>
          </div>
        </dl>
        <span
          class="chip shrink-0"
          :class="monitor.paused ? '' : STATE_TEXT[monitor.state]"
        >{{ monitor.paused ? 'Paused' : monitor.maintenance && monitor.state !== 'down' && monitor.state !== 'degraded' ? 'Maintenance' : STATE_LABEL[monitor.state] }}</span>
      </div>
    </div>

    <div class="mt-5 grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-7">
      <DayBars :days="monitor.days" />
      <Sparkline :points="monitor.spark" :threshold="monitor.slowMs" />
    </div>

    <p class="mt-3 font-mono text-[0.6875rem] text-faint">
      <template v-if="monitor.paused">Monitoring paused</template>
      <template v-else>
        Checked {{ timeAgo(monitor.lastCheckedAt, now) }}
        <template v-if="monitor.lastResponseMs != null"> · {{ formatMs(monitor.lastResponseMs) }}</template>
      </template>
    </p>
  </article>
</template>
