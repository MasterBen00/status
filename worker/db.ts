import type { AdminMonitor, CheckState, CheckSummary, MonitorInput, MonitorState } from '../shared/types'

export interface MonitorRow {
  id: number
  name: string
  url: string
  method: string
  interval_minutes: number
  timeout_ms: number
  slow_ms: number
  expected_status: number | null
  keyword: string | null
  follow_redirects: number
  paused: number
  sort_order: number
  state: MonitorState
  last_checked_at: number | null
  last_change_at: number | null
  last_alert_at: number | null
  last_alert_state: MonitorState | null
  created_at: number
  updated_at: number
}

export interface CheckRow {
  id: number
  monitor_id: number
  ts: number
  state: CheckState
  http_status: number | null
  response_ms: number | null
  ttfb_ms: number | null
  error: string | null
  planned: number
}

export interface IncidentRow {
  id: number
  monitor_id: number
  severity: CheckState
  started_at: number
  ended_at: number | null
  cause: string | null
}

export const toCheckSummary = (r: CheckRow): CheckSummary => ({
  ts: r.ts,
  state: r.state,
  httpStatus: r.http_status,
  responseMs: r.response_ms,
  ttfbMs: r.ttfb_ms,
  error: r.error,
  planned: !!r.planned,
})

export const toAdminMonitor = (m: MonitorRow, last: CheckRow | null): AdminMonitor => ({
  id: m.id,
  name: m.name,
  url: m.url,
  method: m.method === 'HEAD' ? 'HEAD' : 'GET',
  intervalMinutes: m.interval_minutes,
  timeoutMs: m.timeout_ms,
  slowMs: m.slow_ms,
  expectedStatus: m.expected_status,
  keyword: m.keyword,
  followRedirects: !!m.follow_redirects,
  paused: !!m.paused,
  sortOrder: m.sort_order,
  state: m.state,
  lastCheckedAt: m.last_checked_at,
  lastChangeAt: m.last_change_at,
  lastCheck: last ? toCheckSummary(last) : null,
})

export async function listMonitors(db: D1Database): Promise<MonitorRow[]> {
  const { results } = await db.prepare('SELECT * FROM monitors ORDER BY sort_order, id').all<MonitorRow>()
  return results
}

export async function getMonitor(db: D1Database, id: number): Promise<MonitorRow | null> {
  return db.prepare('SELECT * FROM monitors WHERE id = ?').bind(id).first<MonitorRow>()
}

export async function latestChecks(db: D1Database): Promise<Map<number, CheckRow>> {
  // The newest check of each monitor (SQLite returns the row that holds max(ts)).
  const { results } = await db
    .prepare('SELECT *, max(ts) AS _max FROM checks WHERE ts >= ? GROUP BY monitor_id')
    .bind(Date.now() - 7 * 86_400_000)
    .all<CheckRow>()
  return new Map(results.map((r) => [r.monitor_id, r]))
}

export async function insertMonitor(db: D1Database, m: MonitorInput, now: number): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO monitors (name, url, method, interval_minutes, timeout_ms, slow_ms, expected_status, keyword,
         follow_redirects, paused, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(
      m.name, m.url, m.method, m.intervalMinutes, m.timeoutMs, m.slowMs, m.expectedStatus, m.keyword,
      m.followRedirects ? 1 : 0, m.paused ? 1 : 0, m.sortOrder, now, now,
    )
    .first<{ id: number }>()
  return row!.id
}

export async function updateMonitor(db: D1Database, id: number, m: MonitorInput, now: number): Promise<void> {
  await db
    .prepare(
      `UPDATE monitors SET name = ?, url = ?, method = ?, interval_minutes = ?, timeout_ms = ?, slow_ms = ?,
         expected_status = ?, keyword = ?, follow_redirects = ?, paused = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      m.name, m.url, m.method, m.intervalMinutes, m.timeoutMs, m.slowMs, m.expectedStatus, m.keyword,
      m.followRedirects ? 1 : 0, m.paused ? 1 : 0, m.sortOrder, now, id,
    )
    .run()
}

/** Pausing ends any open incident and resets the state so the page shows "Paused", not a stale result. */
export async function onPaused(db: D1Database, id: number, now: number): Promise<void> {
  await db.batch([
    db.prepare('UPDATE incidents SET ended_at = ? WHERE monitor_id = ? AND ended_at IS NULL').bind(now, id),
    db.prepare("UPDATE monitors SET state = 'unknown', last_change_at = ? WHERE id = ?").bind(now, id),
  ])
}

export async function deleteMonitor(db: D1Database, id: number): Promise<void> {
  // D1 enforces foreign keys, but delete children explicitly so it never depends on that.
  await db.batch([
    db.prepare('DELETE FROM checks WHERE monitor_id = ?').bind(id),
    db.prepare('DELETE FROM daily WHERE monitor_id = ?').bind(id),
    db.prepare('DELETE FROM incidents WHERE monitor_id = ?').bind(id),
    db.prepare('DELETE FROM monitors WHERE id = ?').bind(id),
  ])
}
