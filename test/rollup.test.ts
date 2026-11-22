import { describe, expect, it } from 'vitest'
import {
  buildDayBars,
  buildSpark,
  dailyIncrement,
  dayKey,
  lastDays,
  uptimeOverDays,
  uptimePct,
  type DailyRow,
} from '../worker/lib/rollup'

const row = (day: string, o: Partial<DailyRow> = {}): DailyRow => ({
  day,
  total: 288,
  up: 288,
  degraded: 0,
  down: 0,
  response_sum: 288 * 200,
  response_count: 288,
  worst: 0,
  ...o,
})

describe('days', () => {
  it('buckets by the configured time zone', () => {
    const ts = Date.parse('2026-11-21T19:30:00Z') // 01:30 on the 22nd in Dhaka (UTC+6)
    expect(dayKey(ts, 'UTC')).toBe('2026-11-21')
    expect(dayKey(ts, 'Asia/Dhaka')).toBe('2026-11-22')
  })
  it('lists the last N days oldest first, across month ends', () => {
    expect(lastDays('2026-03-02', 4)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02'])
    expect(lastDays('2026-11-22', 90)).toHaveLength(90)
  })
})

describe('uptime', () => {
  it('counts degraded as available', () => {
    expect(uptimePct(100, 0)).toBe(100)
    expect(uptimePct(200, 1)).toBe(99.5)
    expect(uptimePct(0, 0)).toBeNull()
  })
  it('sums only the requested days', () => {
    const rows = [row('2026-11-20', { down: 288 }), row('2026-11-21', { down: 0 }), row('2026-11-22', { down: 144 })]
    expect(uptimeOverDays(rows, ['2026-11-21', '2026-11-22'])).toBe(75)
    expect(uptimeOverDays(rows, ['2026-01-01'])).toBeNull()
  })
})

describe('buildDayBars', () => {
  it('colours each day by its worst state, with incident counts and gaps', () => {
    const days = ['2026-11-20', '2026-11-21', '2026-11-22']
    const bars = buildDayBars(
      days,
      [row('2026-11-21', { degraded: 3, worst: 1 }), row('2026-11-22', { down: 2, worst: 2, response_count: 286, response_sum: 286 * 100 })],
      ['2026-11-22', '2026-11-22'],
    )
    expect(bars.map((b) => b.state)).toEqual(['nodata', 'degraded', 'down'])
    expect(bars[0]).toMatchObject({ uptime: null, checks: 0, incidents: 0, avgMs: null })
    expect(bars[2]).toMatchObject({ incidents: 2, avgMs: 100, checks: 288 })
    expect(bars[2].uptime).toBeCloseTo(99.31, 2)
  })
})

describe('dailyIncrement', () => {
  it('excludes failed checks from the response-time average', () => {
    expect(dailyIncrement('up', 150)).toEqual({ total: 1, up: 1, degraded: 0, down: 0, response_sum: 150, response_count: 1, worst: 0 })
    expect(dailyIncrement('degraded', 4200)).toMatchObject({ degraded: 1, response_sum: 4200, worst: 1 })
    expect(dailyIncrement('down', 15000)).toMatchObject({ down: 1, response_sum: 0, response_count: 0, worst: 2 })
  })
})

describe('buildSpark', () => {
  it('returns a fixed number of buckets with gaps as null', () => {
    const size = 20 * 60_000
    const now = 100 * size + 5
    const spark = buildSpark(
      [
        { bucket: 100, total: 4, down: 0, avg_ms: 210.4, worst: 0 },
        { bucket: 98, total: 4, down: 1, avg_ms: null, worst: 2 },
      ],
      now,
      size,
      4,
    )
    expect(spark.map((p) => p.ms)).toEqual([null, null, null, 210])
    expect(spark.map((p) => p.state)).toEqual(['up', 'down', 'up', 'up'])
    expect(spark[3].t).toBe(100 * size)
  })
})
