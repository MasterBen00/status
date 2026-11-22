import { describe, expect, it, vi } from 'vitest'
import { channelsFromEnv, dispatch, formatTelegram, formatWebhook, type AlertChannel, type AlertEvent } from '../worker/lib/alerts'
import { checkPassword, createSession, safeEqual, verifySession } from '../worker/lib/session'
import { formatDuration, formatUptime } from '../shared/format'

const down: AlertEvent = {
  kind: 'problem',
  monitorName: 'Portfolio',
  url: 'https://baniamin.com/',
  state: 'down',
  previous: 'up',
  error: 'HTTP 502 <Bad Gateway>',
  httpStatus: 502,
  responseMs: 340,
  at: Date.parse('2026-11-22T10:00:00Z'),
  statusPageUrl: 'https://status.baniamin.com',
}

describe('telegram formatting', () => {
  it('formats a problem alert with escaped HTML', () => {
    expect(formatTelegram(down)).toBe(
      [
        '<b>🔴 Portfolio is DOWN</b>',
        'https://baniamin.com/',
        'HTTP 502 &lt;Bad Gateway&gt;',
        'HTTP 502 · 340 ms',
        '<a href="https://status.baniamin.com">Status page</a>',
      ].join('\n'),
    )
  })
  it('formats degraded and recovery alerts', () => {
    expect(formatTelegram({ ...down, state: 'degraded', error: 'Slow response: 20100 ms (threshold 3000 ms)', httpStatus: 200, responseMs: 20100 })).toContain(
      '🟠 Portfolio is DEGRADED',
    )
    const rec = formatTelegram({ ...down, kind: 'recovery', state: 'up', previous: 'down', error: null, httpStatus: 200, responseMs: 180, durationMs: 47 * 60_000 })
    expect(rec).toContain('✅ Portfolio recovered')
    expect(rec).toContain('Down for 47m')
  })
})

describe('webhook formatting', () => {
  it('is Discord-compatible', () => {
    const body = formatWebhook(down)
    expect(body.content).toBe('🔴 Portfolio is DOWN')
    expect(body.embeds[0]).toMatchObject({ color: 0xfb7185, url: 'https://status.baniamin.com', timestamp: '2026-11-22T10:00:00.000Z' })
    expect(formatWebhook({ ...down, kind: 'recovery', state: 'up' }).embeds[0].color).toBe(0xa3e635)
  })
})

describe('channels', () => {
  it('skips quietly when nothing is configured', () => {
    expect(channelsFromEnv({})).toEqual([])
    expect(channelsFromEnv({ TELEGRAM_BOT_TOKEN: 'x' })).toEqual([]) // chat id missing
    expect(channelsFromEnv({ TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1', ALERT_WEBHOOK_URL: 'https://h' }).map((c) => c.name)).toEqual([
      'telegram',
      'webhook',
    ])
  })
  it('keeps going when one channel fails', async () => {
    const good: AlertChannel = { name: 'good', send: vi.fn(async () => {}) }
    const bad: AlertChannel = { name: 'bad', send: async () => { throw new Error('boom') } }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await dispatch([bad, good], down)).toEqual([{ channel: 'bad', error: 'boom' }, { channel: 'good' }])
    expect(good.send).toHaveBeenCalledWith(down)
  })
})

describe('sessions', () => {
  it('signs and verifies, rejecting tampering and expiry', async () => {
    const t = await createSession('secret', 1000, 5000)
    expect(await verifySession(t, 'secret', 2000)).toBe(true)
    expect(await verifySession(t, 'other', 2000)).toBe(false)
    expect(await verifySession(t, 'secret', 7000)).toBe(false)
    expect(await verifySession(t.replace(/^\d+/, '99999999'), 'secret', 2000)).toBe(false)
    expect(await verifySession(undefined, 'secret', 2000)).toBe(false)
  })
  it('compares passwords', async () => {
    expect(await checkPassword('hunter2', 'hunter2', 's')).toBe(true)
    expect(await checkPassword('hunter', 'hunter2', 's')).toBe(false)
    expect(safeEqual('abc', 'abd')).toBe(false)
  })
})

describe('format helpers', () => {
  it('formats durations and uptime', () => {
    expect(formatDuration(45_000)).toBe('45s')
    expect(formatDuration(125 * 60_000)).toBe('2h 5m')
    expect(formatDuration(26 * 3_600_000)).toBe('1d 2h')
    expect(formatUptime(100)).toBe('100%')
    expect(formatUptime(99.987)).toBe('99.98%')
    expect(formatUptime(87.36)).toBe('87.3%')
    expect(formatUptime(null)).toBe('—')
  })
})
