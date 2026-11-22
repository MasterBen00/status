/** Human duration: 45s, 12m, 2h 5m, 3d 4h. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h}h ${m % 60}m` : `${h}h`
  const d = Math.floor(h / 24)
  return h % 24 ? `${d}d ${h % 24}h` : `${d}d`
}

/** Uptime percentage with sensible precision (100%, 99.95%, 87.3%). */
export function formatUptime(pct: number | null): string {
  if (pct == null) return '—'
  if (pct >= 100) return '100%'
  if (pct >= 99) return `${(Math.floor(pct * 100) / 100).toFixed(2)}%`
  return `${(Math.floor(pct * 10) / 10).toFixed(1)}%`
}

export function formatMs(ms: number | null): string {
  if (ms == null) return '—'
  if (ms >= 10_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.round(ms)} ms`
}
