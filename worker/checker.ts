import type { CheckSummary } from '../shared/types'
import type { IncidentRow, MonitorRow } from './db'
import { channelsFromEnv, dispatch, type AlertEvent } from './lib/alerts'
import { budgetLimit, byMostOverdue, OutOfBudget, runBudgeted, SubrequestBudget, unlimited, type CheckLease, type Lease } from './lib/budget'
import { describeFetchError, evaluate, type RawResult } from './lib/evaluate'
import { dailyIncrement, dayKey } from './lib/rollup'
import { decideTransition, isProblem } from './lib/transitions'
import { overlapsMaintenance } from './operations'

const USER_AGENT = 'BaniaminStatus/1.0 (+https://status.baniamin.com)'
const RETRY_DELAY_MS = 2000
const RAW_RETENTION_MS = 30 * 86_400_000
const DAILY_RETENTION_DAYS = 400
const INCIDENT_RETENTION_MS = 400 * 86_400_000
/** Redirects are followed by hand so every hop is paid for from the subrequest budget. */
const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

/**
 * One HTTP request. `await fetch()` resolves when the response headers arrive, so that
 * is our time to first byte; reading the body gives the total response time.
 * Each request (redirect hops included) is paid for from `lease`; if it can't be, this
 * throws OutOfBudget instead of reporting a result.
 */
export async function probe(m: MonitorRow, lease: Lease = unlimited()): Promise<RawResult> {
  const start = Date.now()
  let ttfbMs: number | null = null
  let httpStatus: number | null = null
  try {
    const signal = AbortSignal.timeout(m.timeout_ms)
    let url = m.url
    let res: Response
    for (let hops = 0; ; hops++) {
      if (!lease.take()) throw new OutOfBudget()
      res = await fetch(url, {
        method: m.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        cache: 'no-store',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
        // Never answer from Cloudflare's cache: we want the real origin path users hit on a miss.
        cf: { cacheTtlByStatus: { '100-599': -1 } },
        signal,
      })
      const location = res.headers.get('location')
      if (!m.follow_redirects || !REDIRECT_STATUSES.has(res.status) || !location) break
      if (hops >= MAX_REDIRECTS) throw new Error(`Too many redirects (more than ${MAX_REDIRECTS})`)
      await res.body?.cancel()
      url = new URL(location, url).toString()
    }
    ttfbMs = Date.now() - start
    httpStatus = res.status
    let body: string | null = null
    if (m.keyword && m.method !== 'HEAD') body = await res.text()
    else await res.arrayBuffer() // drain it so the total time includes the download
    return { httpStatus, ttfbMs, responseMs: Date.now() - start, error: null, body }
  } catch (err) {
    if (err instanceof OutOfBudget) throw err
    return { httpStatus, ttfbMs, responseMs: Date.now() - start, error: describeFetchError(err, m.timeout_ms) }
  }
}

const configOf = (m: MonitorRow) => ({
  slowMs: m.slow_ms,
  timeoutMs: m.timeout_ms,
  expectedStatus: m.expected_status,
  keyword: m.keyword,
})

/** Probe + evaluate, retrying a "down" once so one dropped packet doesn't open an incident. */
export async function measure(
  m: MonitorRow,
  lease: Lease = unlimited(),
): Promise<{ raw: RawResult; state: CheckSummary['state']; error: string | null }> {
  let raw = await probe(m, lease)
  let ev = evaluate(raw, configOf(m))
  if (ev.state === 'down') {
    await new Promise((r) => setTimeout(r, RETRY_DELAY_MS))
    raw = await probe(m, lease)
    ev = evaluate(raw, configOf(m))
  }
  return { raw, state: ev.state, error: ev.error }
}

/**
 * Runs one check and records everything: raw check, daily rollup, incident, alert, monitor state.
 * `dueAt` (the cron tick) is stored as last_checked_at so a check that had to wait for a free
 * connection slot doesn't push the monitor past the next tick's isDue() window.
 * Throws OutOfBudget, with nothing recorded, if the lease can't pay for the requests.
 */
export async function checkMonitor(
  env: Env,
  m: MonitorRow,
  dueAt?: number,
  lease: CheckLease = { check: unlimited(), alerts: unlimited() },
): Promise<CheckSummary> {
  const db = env.DB
  const startedAt = Date.now()
  const checkedAt = dueAt != null ? Math.min(dueAt, startedAt) : startedAt
  const { raw, state, error } = await measure(m, lease.check)
  const now = Date.now()
  const planned = await overlapsMaintenance(db, m.id, startedAt, now)
  const summary: CheckSummary = {
    ts: startedAt,
    state,
    httpStatus: raw.httpStatus,
    responseMs: raw.responseMs,
    ttfbMs: raw.ttfbMs,
    error,
    planned,
  }

  const result = db.prepare('INSERT INTO checks (monitor_id, ts, state, http_status, response_ms, ttfb_ms, error, planned) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(m.id, startedAt, state, raw.httpStatus, raw.responseMs, raw.ttfbMs, error, planned ? 1 : 0)
  if (planned) {
    await db.batch([result, db.prepare('UPDATE monitors SET last_checked_at = max(COALESCE(last_checked_at, ?), ?) WHERE id = ?').bind(checkedAt, checkedAt, m.id)])
    return summary
  }

  const open = await db
    .prepare('SELECT * FROM incidents WHERE monitor_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1')
    .bind(m.id)
    .first<IncidentRow>()
  const cooldownMs = Math.max(0, Number(env.ALERT_COOLDOWN_MINUTES) || 15) * 60_000
  const decision = decideTransition({
    prev: m.state,
    next: state,
    openIncident: open?.severity ?? null,
    lastAlertState: m.last_alert_state,
    lastAlertAt: m.last_alert_at,
    now,
    cooldownMs,
  })

  const inc = dailyIncrement(state, raw.responseMs)
  const stmts: D1PreparedStatement[] = [
    result,
    db
      .prepare(
        `INSERT INTO daily (monitor_id, day, total, up, degraded, down, response_sum, response_count, worst)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (monitor_id, day) DO UPDATE SET
           total = total + excluded.total, up = up + excluded.up, degraded = degraded + excluded.degraded,
           down = down + excluded.down, response_sum = response_sum + excluded.response_sum,
           response_count = response_count + excluded.response_count, worst = max(worst, excluded.worst)`,
      )
      .bind(m.id, dayKey(startedAt, env.STATUS_TIMEZONE || 'UTC'), inc.total, inc.up, inc.degraded, inc.down,
        inc.response_sum, inc.response_count, inc.worst),
  ]
  if (decision.incident === 'open') {
    stmts.push(
      db.prepare('INSERT INTO incidents (monitor_id, severity, started_at, cause) VALUES (?, ?, ?, ?)').bind(m.id, state, startedAt, error),
    )
  } else if (decision.incident === 'escalate' && open) {
    stmts.push(db.prepare('UPDATE incidents SET severity = ?, cause = ? WHERE id = ?').bind(state, error, open.id))
  } else if (decision.incident === 'close' && open) {
    stmts.push(db.prepare('UPDATE incidents SET ended_at = ? WHERE id = ?').bind(startedAt, open.id))
  }

  // Alerts: only record "alerted" if at least one channel accepted the message.
  let alertAt = m.last_alert_at
  let alertState = m.last_alert_state
  const channels = channelsFromEnv(env)
  if (decision.alert && channels.length && lease.alerts.take(channels.length)) {
    const event: AlertEvent = {
      kind: decision.alert,
      monitorName: m.name,
      url: m.url,
      state,
      previous: m.state,
      error,
      httpStatus: raw.httpStatus,
      responseMs: raw.responseMs,
      at: now,
      durationMs: decision.alert === 'recovery' && open ? startedAt - open.started_at : null,
      statusPageUrl: env.PUBLIC_URL,
    }
    const results = await dispatch(channels, event)
    if (results.some((r) => !r.error)) {
      alertAt = now
      alertState = state
    }
  }

  stmts.push(
    db
      .prepare(
        `UPDATE monitors SET
           last_change_at = CASE WHEN state != ? THEN ? ELSE last_change_at END,
           state = ?, last_checked_at = ?, last_alert_at = ?, last_alert_state = ?
         WHERE id = ?`,
      )
      .bind(state, startedAt, state, checkedAt, alertAt, alertState, m.id),
  )
  await db.batch(stmts)
  if (isProblem(state)) console.log(`[check] ${m.name}: ${state} — ${error}`)
  return summary
}

/** Is this monitor due at `now`? (30 s of slack so a 5-min monitor matches every 5-min cron tick.) */
export function isDue(m: MonitorRow, now: number): boolean {
  if (m.paused) return false
  if (m.last_checked_at == null) return true
  return now - m.last_checked_at >= m.interval_minutes * 60_000 - 30_000
}

/**
 * A Worker invocation can only have 6 outbound connections open; further fetch() calls queue
 * silently while their timeout clock is already running. Checking dozens of monitors at once
 * therefore inflated response times (false "degraded") and could time out healthy sites
 * (false "down") whenever one site hung. Keep below that limit, leaving room for alert posts.
 */
export const CHECK_CONCURRENCY = 4

/**
 * Check monitors in order with bounded concurrency, logging (not throwing) per-monitor failures.
 * Every fetch draws from one SUBREQUEST_BUDGET; monitors it can't cover are deferred (left
 * untouched, so they stay due) rather than checked.
 */
export async function checkMany(
  env: Env,
  monitors: MonitorRow[],
  dueAt?: number,
): Promise<{ checked: number; deferred: number }> {
  const budget = new SubrequestBudget(budgetLimit(env.SUBREQUEST_BUDGET))
  const alertCost = channelsFromEnv(env).length
  const settled = await runBudgeted(monitors, budget, CHECK_CONCURRENCY, alertCost, (m, lease) =>
    checkMonitor(env, m, dueAt, lease),
  )
  let deferred = 0
  settled.forEach((s, i) => {
    if (s.status === 'rejected') console.error(`[check] ${monitors[i].name} failed to record`, s.reason)
    else if (s.value === 'deferred') deferred++
  })
  if (deferred) console.log(`[check] deferred ${deferred} monitor(s): subrequest budget (${budget.limit}) used up`)
  return { checked: monitors.length - deferred, deferred }
}

/** Cron entry point: check every due monitor, most overdue first. */
export async function runDueChecks(env: Env, now: number): Promise<{ checked: number; deferred: number }> {
  const { results } = await env.DB.prepare('SELECT * FROM monitors WHERE paused = 0').all<MonitorRow>()
  const due = byMostOverdue(
    results.filter((m) => isDue(m, now)),
    now,
  )
  return checkMany(env, due, now)
}

/** Retention: raw checks ~30 days, daily rollups and incidents ~1 year. */
export async function cleanup(env: Env, now: number): Promise<void> {
  const oldestDay = dayKey(now - DAILY_RETENTION_DAYS * 86_400_000, env.STATUS_TIMEZONE || 'UTC')
  await env.DB.batch([
    env.DB.prepare('DELETE FROM checks WHERE ts < ?').bind(now - RAW_RETENTION_MS),
    env.DB.prepare('DELETE FROM daily WHERE day < ?').bind(oldestDay),
    env.DB.prepare('DELETE FROM incidents WHERE ended_at IS NOT NULL AND ended_at < ?').bind(now - INCIDENT_RETENTION_MS),
    env.DB.prepare('DELETE FROM maintenance_windows WHERE ends_at < ?').bind(now - INCIDENT_RETENTION_MS),
  ])
}
