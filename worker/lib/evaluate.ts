import type { CheckState } from '../../shared/types'

export interface CheckConfig {
  slowMs: number
  timeoutMs: number
  expectedStatus: number | null
  keyword: string | null
}

/** What we measured for one request. */
export interface RawResult {
  httpStatus: number | null
  ttfbMs: number | null
  responseMs: number | null
  /** Network / timeout error, if the request failed outright. */
  error: string | null
  /** Response body (only read when a keyword is configured). */
  body?: string | null
}

export interface Evaluation {
  state: CheckState
  error: string | null
}

/**
 * Turns a raw measurement into up / degraded / down.
 * - down: request failed, wrong status code, or keyword missing
 * - degraded: everything fine but slower than the monitor's threshold
 *   (the "returns 200 after 20 s" case)
 */
export function evaluate(raw: RawResult, cfg: CheckConfig): Evaluation {
  if (raw.error || raw.httpStatus == null) {
    return { state: 'down', error: raw.error ?? 'No response' }
  }
  const status = raw.httpStatus
  if (cfg.expectedStatus != null) {
    if (status !== cfg.expectedStatus) {
      return { state: 'down', error: `Expected HTTP ${cfg.expectedStatus}, got ${status}` }
    }
  } else if (status >= 400 || status < 200) {
    return { state: 'down', error: `HTTP ${status}` }
  }
  if (cfg.keyword && !(raw.body ?? '').includes(cfg.keyword)) {
    return { state: 'down', error: `Keyword "${cfg.keyword}" not found in response` }
  }
  const slowest = Math.max(raw.responseMs ?? 0, raw.ttfbMs ?? 0)
  if (slowest > cfg.slowMs) {
    return { state: 'degraded', error: `Slow response: ${slowest} ms (threshold ${cfg.slowMs} ms)` }
  }
  return { state: 'up', error: null }
}

/** Friendly text for fetch() failures. */
export function describeFetchError(err: unknown, timeoutMs: number): string {
  const e = err as { name?: string; message?: string } | null
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return `Timed out after ${timeoutMs} ms`
  const msg = (e?.message || String(err)).trim()
  // workerd reports DNS / connect failures as an opaque "internal error; reference = ..."
  if (/internal error/i.test(msg)) return 'Could not connect (DNS lookup or connection failed)'
  return msg.length > 300 ? `${msg.slice(0, 297)}...` : msg || 'Request failed'
}
