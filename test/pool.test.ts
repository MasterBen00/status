import { describe, expect, it } from 'vitest'
import { mapSettled } from '../worker/lib/pool'

describe('mapSettled', () => {
  it('never runs more than `limit` calls at once and keeps result order', async () => {
    let active = 0
    let peak = 0
    const res = await mapSettled([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, 5 + (n % 3)))
      active--
      if (n === 4) throw new Error('boom')
      return n * 2
    })
    expect(peak).toBe(3)
    expect(res.map((r) => (r.status === 'fulfilled' ? r.value : 'x'))).toEqual([2, 4, 6, 'x', 10, 12, 14, 16, 18, 20])
  })
  it('handles an empty list', async () => {
    expect(await mapSettled([], 4, async () => 1)).toEqual([])
  })
})
