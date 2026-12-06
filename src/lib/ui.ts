import type { DayState, MaintenanceWindow, MonitorState, OverallState } from '../../shared/types'

export const STATE_LABEL: Record<MonitorState, string> = {
  up: 'Operational',
  degraded: 'Degraded',
  down: 'Down',
  unknown: 'Pending',
}

export const OVERALL_LABEL: Record<OverallState, string> = {
  operational: 'All systems operational',
  degraded: 'Degraded performance',
  outage: 'Service outage',
  maintenance: 'Scheduled maintenance in progress',
  unknown: 'Waiting for the first checks',
}

/** Tailwind classes per state (text colour + matching dot/bar background). */
export const STATE_TEXT: Record<MonitorState | DayState, string> = {
  up: 'text-ok',
  degraded: 'text-warn',
  down: 'text-danger',
  unknown: 'text-muted',
  nodata: 'text-faint',
}
export const STATE_BG: Record<MonitorState | DayState, string> = {
  up: 'bg-up',
  degraded: 'bg-degraded',
  down: 'bg-down',
  unknown: 'bg-faint',
  nodata: 'bg-nodata',
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
export function timeAgo(ts: number | null, now = Date.now()): string {
  if (ts == null) return 'never'
  const s = Math.round((ts - now) / 1000)
  if (Math.abs(s) < 45) return 'just now'
  const m = Math.round(s / 60)
  if (Math.abs(m) < 60) return rtf.format(m, 'minute')
  const h = Math.round(m / 60)
  if (Math.abs(h) < 24) return rtf.format(h, 'hour')
  return rtf.format(Math.round(h / 24), 'day')
}

export function formatDateTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ts)
}

export function maintenanceLabel(window: MaintenanceWindow, now: number): string {
  if (window.cancelledAt != null) return window.cancelledAt <= window.startsAt ? 'Cancelled' : 'Ended early'
  if (now < window.startsAt) return 'Scheduled'
  return now < window.endsAt ? 'In progress' : 'Completed'
}

export function formatDay(day: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    Date.parse(`${day}T00:00:00Z`),
  )
}
