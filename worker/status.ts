import type { PublicIncident, PublicMonitor, StatusPayload } from '../shared/types'
import { listMonitors, type IncidentRow } from './db'
import {
  buildDayBars,
  buildSpark,
  dayKey,
  lastDays,
  uptimeOverDays,
  uptimePct,
  type BucketRow,
  type DailyRow,
} from './lib/rollup'
import { overallState } from './lib/transitions'
import { activeMaintenanceIds, listMaintenance, updatesFor } from './operations'

const DAYS = 90
const SPARK_BUCKET_MS = 20 * 60_000 // 72 buckets = last 24 h
const SPARK_BUCKETS = 72

const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

export async function publicIncidents(db: D1Database, now = Date.now()): Promise<PublicIncident[]> {
  const { results } = await db.prepare(
    `SELECT i.*, m.name AS monitor_name FROM incidents i JOIN monitors m ON m.id = i.monitor_id
     ORDER BY (i.ended_at IS NULL) DESC, i.started_at DESC LIMIT 25`,
  ).all<IncidentRow & { monitor_name: string }>()
  const updates = await updatesFor(db, results.map((incident) => incident.id))
  return results.map((i) => ({
    id: i.id,
    monitorId: i.monitor_id,
    monitorName: i.monitor_name,
    severity: i.severity,
    startedAt: i.started_at,
    endedAt: i.ended_at,
    durationMs: (i.ended_at ?? now) - i.started_at,
    cause: i.cause,
    updates: updates.get(i.id) ?? [],
  }))
}

/** Everything the public page needs. */
export async function buildStatus(env: Env, now = Date.now()): Promise<StatusPayload> {
  const db = env.DB
  const tz = env.STATUS_TIMEZONE || 'UTC'
  const days = lastDays(dayKey(now, tz), DAYS)
  const firstBucket = Math.floor(now / SPARK_BUCKET_MS) - SPARK_BUCKETS + 1
  const sparkFrom = firstBucket * SPARK_BUCKET_MS
  const dayCutoff = now - 86_400_000

  const [monitors, daily, buckets, last, incidents, incidentStarts, planned, maintenance] = await Promise.all([
    listMonitors(db),
    db.prepare('SELECT * FROM daily WHERE day >= ?').bind(days[0]).all<DailyRow>(),
    db
      .prepare(
        `SELECT monitor_id, ts / ${SPARK_BUCKET_MS} AS bucket, count(*) AS total,
           sum(state = 'down') AS down,
           avg(CASE WHEN state != 'down' THEN response_ms END) AS avg_ms,
           max(CASE state WHEN 'down' THEN 2 WHEN 'degraded' THEN 1 ELSE 0 END) AS worst
         FROM checks WHERE ts BETWEEN ? AND ? AND planned = 0 GROUP BY monitor_id, bucket`,
      )
      .bind(sparkFrom, now)
      .all<BucketRow & { monitor_id: number }>(),
    db
      .prepare(
        `SELECT monitor_id, response_ms, max(ts) AS ts, count(*) AS total, sum(state = 'down') AS down
         FROM checks WHERE ts BETWEEN ? AND ? AND planned = 0 GROUP BY monitor_id`,
      )
      .bind(dayCutoff, now)
      .all<{ monitor_id: number; response_ms: number | null; total: number; down: number }>(),
    publicIncidents(db, now),
    db
      .prepare('SELECT monitor_id, started_at FROM incidents WHERE started_at >= ?')
      .bind(Date.parse(`${days[0]}T00:00:00Z`) - 86_400_000)
      .all<{ monitor_id: number; started_at: number }>(),
    activeMaintenanceIds(db, now),
    listMaintenance(db, now),
  ])

  const group = <T extends { monitor_id?: number }>(rows: T[]) => {
    const map = new Map<number, T[]>()
    for (const r of rows) {
      const id = r.monitor_id as number
      let list = map.get(id)
      if (!list) map.set(id, (list = []))
      list.push(r)
    }
    return map
  }
  const dailyBy = group(daily.results)
  const bucketsBy = group(buckets.results)
  const lastBy = new Map(last.results.map((r) => [r.monitor_id, r]))
  const incidentDaysBy = new Map<number, string[]>()
  for (const r of incidentStarts.results) {
    const list = incidentDaysBy.get(r.monitor_id) ?? []
    list.push(dayKey(r.started_at, tz))
    incidentDaysBy.set(r.monitor_id, list)
  }

  const publicMonitors: PublicMonitor[] = monitors.map((m) => {
    const rows = dailyBy.get(m.id) ?? []
    const b = bucketsBy.get(m.id) ?? []
    const lastDay = lastBy.get(m.id)
    return {
      id: m.id,
      name: m.name,
      host: hostOf(m.url),
      url: m.url,
      state: m.paused ? 'unknown' : m.state,
      paused: !!m.paused,
      maintenance: planned.has(m.id),
      lastCheckedAt: m.last_checked_at,
      lastResponseMs: lastDay?.response_ms ?? null,
      slowMs: m.slow_ms,
      uptime: {
        d1: lastDay ? uptimePct(lastDay.total, lastDay.down) : null,
        d7: uptimeOverDays(rows, days.slice(-7)),
        d30: uptimeOverDays(rows, days.slice(-30)),
      },
      days: buildDayBars(days, rows, incidentDaysBy.get(m.id) ?? []),
      spark: buildSpark(b, now, SPARK_BUCKET_MS, SPARK_BUCKETS),
    }
  })

  const detected = overallState(monitors.filter((m) => !m.paused).map((m) => m.state))
  return {
    generatedAt: now,
    timezone: tz,
    overall: planned.size && (detected === 'operational' || detected === 'unknown') ? 'maintenance' : detected,
    monitors: publicMonitors,
    incidents,
    maintenance,
  }
}
