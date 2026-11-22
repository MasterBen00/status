<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { SparkPoint } from '../../shared/types'
import { formatMs } from '../../shared/format'
import { formatDateTime } from '../lib/ui'

const props = defineProps<{ points: SparkPoint[]; threshold?: number }>()

const W = 240
const H = 56
const PAD = 4
const gid = `spark-${useId()}`

const values = computed(() => props.points.map((p) => p.ms).filter((v): v is number => v != null))
const max = computed(() => Math.max(100, ...values.value) * 1.15)
const avg = computed(() => (values.value.length ? values.value.reduce((a, b) => a + b, 0) / values.value.length : null))

const x = (i: number) => PAD + (i / Math.max(1, props.points.length - 1)) * (W - PAD * 2)
const y = (v: number) => H - PAD - (v / max.value) * (H - PAD * 2)

/** Line segments, broken where there is no data. */
const segments = computed(() => {
  const out: { line: string; area: string }[] = []
  let cur: [number, number][] = []
  const flush = () => {
    if (cur.length) {
      const pts = cur.length === 1 ? [cur[0], [cur[0][0] + 1, cur[0][1]] as [number, number]] : cur
      const line = pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
      const area = `M${pts[0][0].toFixed(1)},${H} L${line.replace(/ /g, ' L')} L${pts[pts.length - 1][0].toFixed(1)},${H} Z`
      out.push({ line, area })
    }
    cur = []
  }
  props.points.forEach((p, i) => {
    if (p.ms == null) flush()
    else cur.push([x(i), y(p.ms)])
  })
  flush()
  return out
})

const marks = computed(() =>
  props.points
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.state !== 'up')
    .map(({ p, i }) => ({ cx: x(i), cy: p.ms != null ? y(p.ms) : H - PAD, state: p.state })),
)

const hover = ref<number | null>(null)
function onMove(e: PointerEvent) {
  const el = e.currentTarget as SVGElement
  const r = el.getBoundingClientRect()
  const rel = ((e.clientX - r.left) / r.width) * W
  hover.value = Math.max(0, Math.min(props.points.length - 1, Math.round(((rel - PAD) / (W - PAD * 2)) * (props.points.length - 1))))
}
const hovered = computed(() => (hover.value == null ? null : props.points[hover.value]))
</script>

<template>
  <div class="relative">
    <div class="mb-1 flex items-baseline justify-between font-mono text-[0.625rem] tracking-[0.12em] text-faint uppercase">
      <span>Response · 24h</span>
      <span v-if="hovered" class="normal-case tracking-normal text-fg">
        {{ formatMs(hovered.ms) }} <span class="text-faint">· {{ formatDateTime(hovered.t) }}</span>
      </span>
      <span v-else-if="avg != null" class="normal-case tracking-normal text-muted">avg {{ formatMs(avg) }}</span>
    </div>
    <svg
      :viewBox="`0 0 ${W} ${H}`"
      preserveAspectRatio="none"
      class="h-14 w-full touch-none overflow-visible"
      role="img"
      :aria-label="avg != null ? `Average response time ${Math.round(avg)} ms over the last 24 hours` : 'No response data yet'"
      @pointermove="onMove"
      @pointerleave="hover = null"
    >
      <defs>
        <linearGradient :id="`${gid}-line`" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="#7c6cff" />
          <stop offset=".5" stop-color="#5b8cff" />
          <stop offset="1" stop-color="#22d3ee" />
        </linearGradient>
        <linearGradient :id="`${gid}-fill`" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#5b8cff" stop-opacity=".28" />
          <stop offset="1" stop-color="#5b8cff" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line
        v-if="threshold && threshold < max"
        :x1="PAD"
        :x2="W - PAD"
        :y1="y(threshold)"
        :y2="y(threshold)"
        stroke="var(--c-degraded)"
        stroke-opacity=".45"
        stroke-dasharray="3 3"
        vector-effect="non-scaling-stroke"
      />
      <template v-for="(s, i) in segments" :key="i">
        <path :d="s.area" :fill="`url(#${gid}-fill)`" />
        <polyline
          :points="s.line"
          fill="none"
          :stroke="`url(#${gid}-line)`"
          stroke-width="1.75"
          stroke-linejoin="round"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
      </template>
      <line
        v-if="hover != null"
        :x1="x(hover)"
        :x2="x(hover)"
        :y1="0"
        :y2="H"
        stroke="var(--c-line-strong)"
        vector-effect="non-scaling-stroke"
      />
      <!-- non-scaling dots: drawn as tiny vertical lines with round caps -->
      <line
        v-for="(m, i) in marks"
        :key="`m${i}`"
        :x1="m.cx"
        :x2="m.cx"
        :y1="m.cy"
        :y2="m.cy"
        :stroke="m.state === 'down' ? 'var(--c-down)' : 'var(--c-degraded)'"
        stroke-width="5"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    <p v-if="!values.length" class="absolute inset-x-0 top-1/2 text-center text-xs text-faint">No data yet</p>
  </div>
</template>
