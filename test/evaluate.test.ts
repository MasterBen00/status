import { describe, expect, it } from 'vitest'
import { describeFetchError, evaluate } from '../worker/lib/evaluate'
import { validateMonitor } from '../worker/lib/validate'

const cfg = { slowMs: 3000, timeoutMs: 15000, expectedStatus: null, keyword: null }
const ok = { httpStatus: 200, ttfbMs: 120, responseMs: 180, error: null }

describe('evaluate', () => {
  it('is up for a fast 2xx', () => {
    expect(evaluate(ok, cfg)).toEqual({ state: 'up', error: null })
  })

  it('treats 3xx as up when redirects are not followed', () => {
    expect(evaluate({ ...ok, httpStatus: 308 }, cfg).state).toBe('up')
  })

  it('is degraded when a 200 takes 20 s (the proxy misconfiguration case)', () => {
    const r = evaluate({ ...ok, ttfbMs: 19_800, responseMs: 20_100 }, cfg)
    expect(r.state).toBe('degraded')
    expect(r.error).toContain('20100 ms')
  })

  it('uses TTFB too, not just total time', () => {
    expect(evaluate({ ...ok, ttfbMs: 3500, responseMs: 2000 }, cfg).state).toBe('degraded')
  })

  it('is down on network errors and 4xx/5xx', () => {
    expect(evaluate({ httpStatus: null, ttfbMs: null, responseMs: 15000, error: 'Timed out after 15000 ms' }, cfg)).toEqual({
      state: 'down',
      error: 'Timed out after 15000 ms',
    })
    expect(evaluate({ ...ok, httpStatus: 503 }, cfg)).toEqual({ state: 'down', error: 'HTTP 503' })
    expect(evaluate({ ...ok, httpStatus: 404 }, cfg).state).toBe('down')
  })

  it('honours an expected status code', () => {
    const c = { ...cfg, expectedStatus: 301 }
    expect(evaluate({ ...ok, httpStatus: 301 }, c).state).toBe('up')
    expect(evaluate({ ...ok, httpStatus: 200 }, c)).toEqual({ state: 'down', error: 'Expected HTTP 301, got 200' })
  })

  it('checks the keyword before slowness', () => {
    const c = { ...cfg, keyword: 'Baniamin' }
    expect(evaluate({ ...ok, body: '<h1>Baniamin Shams</h1>' }, c).state).toBe('up')
    expect(evaluate({ ...ok, responseMs: 9000, body: 'Bad gateway' }, c)).toEqual({
      state: 'down',
      error: 'Keyword "Baniamin" not found in response',
    })
  })
})

describe('describeFetchError', () => {
  it('names timeouts', () => {
    expect(describeFetchError(new DOMException('x', 'TimeoutError'), 5000)).toBe('Timed out after 5000 ms')
  })
  it('passes other messages through, truncated', () => {
    expect(describeFetchError(new Error('getaddrinfo ENOTFOUND'), 5000)).toBe('getaddrinfo ENOTFOUND')
    expect(describeFetchError(new Error('x'.repeat(400)), 5000)).toHaveLength(300)
  })
  it("translates workerd's opaque DNS/connect failure", () => {
    expect(describeFetchError(new Error('internal error; reference = abc123'), 5000)).toBe(
      'Could not connect (DNS lookup or connection failed)',
    )
  })
})

describe('validateMonitor', () => {
  it('fills defaults', () => {
    const r = validateMonitor({ name: ' Site ', url: 'https://example.com' })
    expect(r).toEqual({
      value: {
        name: 'Site',
        url: 'https://example.com/',
        method: 'GET',
        intervalMinutes: 5,
        timeoutMs: 15000,
        slowMs: 3000,
        expectedStatus: null,
        keyword: null,
        followRedirects: true,
        paused: false,
        sortOrder: 0,
      },
    })
  })
  it('rejects bad input', () => {
    expect(validateMonitor({ name: 'x', url: 'ftp://x' })).toHaveProperty('error')
    expect(validateMonitor({ name: '', url: 'https://x.com' })).toHaveProperty('error')
    expect(validateMonitor({ name: 'x', url: 'https://x.com', intervalMinutes: 0 })).toHaveProperty('error')
    expect(validateMonitor({ name: 'x', url: 'https://x.com', method: 'HEAD', keyword: 'a' })).toHaveProperty('error')
  })
})
