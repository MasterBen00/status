import type { CheckState, DayBar, DayState, SparkPoint } from '../../shared/types'

const formatters = new Map<string, Intl.DateTimeFormat>()

/** YYYY-MM-DD of `ts` in the given IANA time zone. */
export function dayKey(ts: number, timeZone: string): string {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    formatters.set(timeZone, f)
  }
  return f.format(ts)
}

/** The `count` day keys ending with `today`, oldest first. */
export function lastDays(today: string, count: number): string[] {
  const base = Date.parse(`${today}T00:00:00Z`)
  const out: string[] = []
  for (let i = count - 1; i >= 0; i--) out.push(new Date(base - i * 86_400_000).toISOString().slice(0, 10))
  return out
}

export const WORST_TO_STATE: CheckState[] = ['up', 'degraded', 'down']
const toState = (worst: number | null | undefined): CheckState =>
  WORST_TO_STATE[Math.min(2, Math.max(0, worst ?? 0))]

export interface DailyRow {
  monitor_id?: number
  day: string
  total: number
  up: number
  degraded: number
  down: number
  response_sum: number
  response_count: number
  worst: number
}

/** % of checks that were not down (degraded still counts as available). */
export function uptimePct(total: number, down: number): number | null {
  if (!total) return null
  return ((total - down) / total) * 100
}

/** One bar per day for the strip; days without data are 'nodata'. */
export function buildDayBars(days: string[], rows: DailyRow[], incidentDays: string[]): DayBar[] {
  const byDay = new Map(rows.map((r) => [r.day, r]))
  const incidents = new Map<string, number>()
  for (const d of incidentDays) incidents.set(d, (incidents.get(d) ?? 0) + 1)
  return days.map((day) => {
    const r = byDay.get(day)
    const state: DayState = r && r.total ? toState(r.worst) : 'nodata'
    return {
      day,
      state,
      uptime: r ? uptimePct(r.total, r.down) : null,
      checks: r?.total ?? 0,
      incidents: incidents.get(day) ?? 0,
      avgMs: r && r.response_count ? Math.round(r.response_sum / r.response_count) : null,
    }
  })
}

/** Uptime over the rows whose day is in `days`. */
export function uptimeOverDays(rows: DailyRow[], days: string[]): number | null {
  const want = new Set(days)
  let total = 0
  let down = 0
  for (const r of rows) {
    if (!want.has(r.day)) continue
    total += r.total
    down += r.down
  }
  return uptimePct(total, down)
}

export interface BucketRow {
  monitor_id?: number
  bucket: number // floor(ts / size)
  total: number
  down: number
  avg_ms: number | null
  worst: number
}

/** Fixed-size sparkline: `count` buckets of `sizeMs` ending at `now`, gaps filled with null. */
export function buildSpark(rows: BucketRow[], now: number, sizeMs: number, count: number): SparkPoint[] {
  const byBucket = new Map(rows.map((r) => [r.bucket, r]))
  const last = Math.floor(now / sizeMs)
  const out: SparkPoint[] = []
  for (let b = last - count + 1; b <= last; b++) {
    const r = byBucket.get(b)
    out.push({ t: b * sizeMs, ms: r?.avg_ms != null ? Math.round(r.avg_ms) : null, state: toState(r?.worst) })
  }
  return out
}

/** Values to add to a daily rollup row for one check. */
export function dailyIncrement(state: CheckState, responseMs: number | null) {
  return {
    total: 1,
    up: state === 'up' ? 1 : 0,
    degraded: state === 'degraded' ? 1 : 0,
    down: state === 'down' ? 1 : 0,
    response_sum: state !== 'down' && responseMs != null ? responseMs : 0,
    response_count: state !== 'down' && responseMs != null ? 1 : 0,
    worst: WORST_TO_STATE.indexOf(state),
  }
}
