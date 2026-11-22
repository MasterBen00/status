<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DayBar } from '../../shared/types'
import { formatMs, formatUptime } from '../../shared/format'
import { STATE_BG, formatDay } from '../lib/ui'

const props = defineProps<{ days: DayBar[] }>()

const active = ref<number | null>(null)
const strip = ref<HTMLElement | null>(null)
const tipLeft = ref(0)

// On phones only the last 45 days fit comfortably.
const MOBILE_DAYS = 45

const STATE_WORD: Record<DayBar['state'], string> = {
  up: 'No issues',
  degraded: 'Degraded',
  down: 'Outage',
  nodata: 'No data',
}

function show(i: number, el: EventTarget | null) {
  active.value = i
  const bar = el as HTMLElement | null
  if (!bar || !strip.value) return
  const s = strip.value.getBoundingClientRect()
  const b = bar.getBoundingClientRect()
  // keep the 13rem tooltip inside the strip
  const half = 104
  tipLeft.value = Math.min(Math.max(b.left - s.left + b.width / 2, half), s.width - half)
}

const day = computed(() => (active.value == null ? null : props.days[active.value]))
</script>

<template>
  <div ref="strip" class="relative" @mouseleave="active = null">
    <div class="flex h-9 items-stretch gap-[2px] sm:gap-[3px]" role="list" aria-label="Daily status, last 90 days">
      <button
        v-for="(d, i) in days"
        :key="d.day"
        type="button"
        role="listitem"
        class="min-w-0 flex-1 rounded-[3px] transition-[transform,opacity] duration-150 hover:scale-y-110 focus-visible:scale-y-110"
        :class="[
          STATE_BG[d.state],
          i < days.length - MOBILE_DAYS ? 'hidden sm:block' : '',
          active != null && active !== i ? 'opacity-60' : '',
        ]"
        :aria-label="`${formatDay(d.day)}: ${STATE_WORD[d.state]}`"
        @mouseenter="show(i, $event.currentTarget)"
        @focus="show(i, $event.currentTarget)"
        @click="show(i, $event.currentTarget)"
        @blur="active = null"
      />
    </div>
    <div class="mt-2 flex justify-between font-mono text-[0.625rem] tracking-[0.12em] text-faint uppercase">
      <span class="hidden sm:inline">90 days ago</span>
      <span class="sm:hidden">45 days ago</span>
      <span>Today</span>
    </div>

    <Transition
      enter-from-class="opacity-0 translate-y-1"
      leave-to-class="opacity-0"
      enter-active-class="transition duration-150"
      leave-active-class="transition duration-100"
    >
      <div
        v-if="day"
        class="pointer-events-none absolute bottom-full z-20 mb-2 w-52 -translate-x-1/2 rounded-2xl border border-line-strong bg-raised p-3 text-sm shadow-2xl"
        :style="{ left: `${tipLeft}px` }"
        role="tooltip"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-medium">{{ formatDay(day.day) }}</span>
          <span class="size-2 rounded-full" :class="STATE_BG[day.state]" />
        </div>
        <div class="mt-1 text-muted">{{ STATE_WORD[day.state] }}</div>
        <dl v-if="day.state !== 'nodata'" class="mt-2 grid grid-cols-2 gap-y-1 font-mono text-xs">
          <dt class="text-faint">Uptime</dt>
          <dd class="text-right">{{ formatUptime(day.uptime) }}</dd>
          <dt class="text-faint">Incidents</dt>
          <dd class="text-right">{{ day.incidents }}</dd>
          <dt class="text-faint">Avg resp.</dt>
          <dd class="text-right">{{ formatMs(day.avgMs) }}</dd>
          <dt class="text-faint">Checks</dt>
          <dd class="text-right">{{ day.checks }}</dd>
        </dl>
      </div>
    </Transition>
  </div>
</template>
