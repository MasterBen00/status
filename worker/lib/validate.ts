import type { MonitorInput } from '../../shared/types'

type Result = { value: MonitorInput } | { error: string }

const int = (v: unknown, def: number) => (v === undefined || v === null || v === '' ? def : Number(v))

/** Validates and normalises the admin form payload. */
export function validateMonitor(input: unknown): Result {
  if (!input || typeof input !== 'object') return { error: 'Invalid body' }
  const b = input as Record<string, unknown>

  const name = typeof b.name === 'string' ? b.name.trim() : ''
  if (!name || name.length > 80) return { error: 'Name is required (max 80 characters)' }

  const url = typeof b.url === 'string' ? b.url.trim() : ''
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { error: 'URL is not valid' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { error: 'URL must start with http:// or https://' }

  const method = b.method === 'HEAD' ? 'HEAD' : 'GET'
  const intervalMinutes = int(b.intervalMinutes, 5)
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 60) return { error: 'Interval must be 1–60 minutes' }
  const timeoutMs = int(b.timeoutMs, 15000)
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30000) return { error: 'Timeout must be 1000–30000 ms' }
  const slowMs = int(b.slowMs, 3000)
  if (!Number.isInteger(slowMs) || slowMs < 50 || slowMs > 60000) return { error: 'Slow threshold must be 50–60000 ms' }

  let expectedStatus: number | null = null
  if (b.expectedStatus !== undefined && b.expectedStatus !== null && b.expectedStatus !== '') {
    expectedStatus = Number(b.expectedStatus)
    if (!Number.isInteger(expectedStatus) || expectedStatus < 100 || expectedStatus > 599) return { error: 'Expected status must be 100–599' }
  }

  const keyword = typeof b.keyword === 'string' && b.keyword.trim() ? b.keyword.trim() : null
  if (keyword && keyword.length > 200) return { error: 'Keyword is too long (max 200)' }
  if (keyword && method === 'HEAD') return { error: 'Keyword checks need GET (HEAD has no body)' }

  const sortOrder = int(b.sortOrder, 0)
  if (!Number.isInteger(sortOrder)) return { error: 'Sort order must be a whole number' }

  return {
    value: {
      name,
      url: parsed.toString(),
      method,
      intervalMinutes,
      timeoutMs,
      slowMs,
      expectedStatus,
      keyword,
      followRedirects: b.followRedirects !== false,
      paused: b.paused === true,
      sortOrder,
    },
  }
}
