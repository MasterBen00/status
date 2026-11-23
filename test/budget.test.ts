import { describe, expect, it } from 'vitest'
import {
  budgetLimit,
  byMostOverdue,
  CHECK_RESERVE,
  DEFAULT_SUBREQUEST_BUDGET,
  OutOfBudget,
  runBudgeted,
  SubrequestBudget,
  unlimited,
  type CheckLease,
} from '../worker/lib/budget'

const MIN = 60_000

describe('budgetLimit', () => {
  it('defaults to the Free-plan budget and accepts a positive integer', () => {
    expect(budgetLimit(undefined)).toBe(DEFAULT_SUBREQUEST_BUDGET)
    expect(budgetLimit('')).toBe(DEFAULT_SUBREQUEST_BUDGET)
    expect(budgetLimit('abc')).toBe(DEFAULT_SUBREQUEST_BUDGET)
    expect(budgetLimit('0')).toBe(DEFAULT_SUBREQUEST_BUDGET)
    expect(budgetLimit('500')).toBe(500)
  })
})

describe('SubrequestBudget', () => {
  it('admits a check only if both attempts and its alerts fit', () => {
    const b = new SubrequestBudget(CHECK_RESERVE + 2)
    expect(b.admit(3)).toBeNull()
    expect(b.admit(2)).not.toBeNull()
    expect(b.remaining).toBe(0)
    expect(b.admit(0)).toBeNull()
  })

  it('spends the lease first, then the pool, and returns what is left on release', () => {
    const b = new SubrequestBudget(10)
    const lease = b.admit(1)!
    expect(b.remaining).toBe(7)
    expect(lease.check.take()).toBe(true) // attempt
    expect(lease.check.take()).toBe(true) // retry
    expect(b.remaining).toBe(7)
    expect(lease.check.take()).toBe(true) // redirect hop, from the pool
    expect(b.remaining).toBe(6)
    lease.check.release()
    lease.alerts.release()
    expect(b.remaining).toBe(7)
  })

  it('keeps alert subrequests aside even when the pool runs dry', () => {
    const b = new SubrequestBudget(CHECK_RESERVE + 2)
    const lease = b.admit(2)!
    lease.check.take(2)
    expect(lease.check.take()).toBe(false)
    expect(lease.alerts.take(2)).toBe(true)
  })

  it('unlimited leases never run out', () => {
    const l = unlimited()
    for (let i = 0; i < 1000; i++) expect(l.take()).toBe(true)
  })
})

describe('byMostOverdue', () => {
  const m = (id: number, interval: number, last: number | null) => ({ id, interval_minutes: interval, last_checked_at: last })
  it('puts never-checked first, then the longest past due, ties by id', () => {
    const now = 100 * MIN
    const list = [m(1, 5, now - 5 * MIN), m(2, 5, now - 15 * MIN), m(3, 60, null), m(4, 5, now - 5 * MIN), m(5, 1, now - 3 * MIN)]
    expect(byMostOverdue(list, now).map((x) => x.id)).toEqual([3, 2, 5, 1, 4])
  })
  it('a deferred monitor overtakes the ones that were checked on the next run', () => {
    // Run 1 at t=0: both are due, only room for one.
    const a = m(1, 5, -5 * MIN)
    const b = m(2, 5, -5 * MIN)
    const [first] = byMostOverdue([a, b], 0)
    first.last_checked_at = 0 // checked; the other was deferred and keeps its timestamp
    expect(byMostOverdue([a, b], 5 * MIN)[0]).not.toBe(first)
  })
})

describe('runBudgeted', () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  /** A fake check: `cost` fetches, then one alert per channel. Throws OutOfBudget like probe(). */
  const fakeCheck = (cost: number, channels: number, ran: number[]) => async (id: number, lease: CheckLease) => {
    for (let i = 0; i < cost; i++) {
      if (!lease.check.take()) throw new OutOfBudget()
      await sleep(1)
    }
    if (channels) expect(lease.alerts.take(channels)).toBe(true)
    ran.push(id)
  }

  it('checks everything when the budget covers it', async () => {
    const ran: number[] = []
    const res = await runBudgeted([1, 2, 3], new SubrequestBudget(45), 4, 1, fakeCheck(1, 1, ran))
    expect(res.map((r) => r.status === 'fulfilled' && r.value)).toEqual(['checked', 'checked', 'checked'])
  })

  it('defers the tail of the list once the budget is used up, never more than the budget', async () => {
    const ran: number[] = []
    const budget = new SubrequestBudget(10)
    const items = Array.from({ length: 30 }, (_, i) => i)
    const res = await runBudgeted(items, budget, 4, 1, fakeCheck(1, 1, ran))
    const outcome = res.map((r) => (r.status === 'fulfilled' ? r.value : 'error'))
    const firstDeferred = outcome.indexOf('deferred')
    expect(firstDeferred).toBeGreaterThan(0)
    // Strict order: everything after the first deferral is deferred too.
    expect(outcome.slice(firstDeferred).every((o) => o === 'deferred')).toBe(true)
    expect(ran.length).toBe(firstDeferred)
    // Each check used 2 subrequests (1 fetch + 1 alert), and nothing leaked.
    expect(budget.remaining).toBe(10 - ran.length * 2)
    expect(budget.remaining).toBeGreaterThanOrEqual(0)
  })

  it('defers (does not fail) a check that runs dry mid-way, e.g. on redirects', async () => {
    const ran: number[] = []
    const res = await runBudgeted([1, 2], new SubrequestBudget(CHECK_RESERVE + 1), 1, 0, fakeCheck(5, 0, ran))
    expect(res.map((r) => r.status === 'fulfilled' && r.value)).toEqual(['deferred', 'deferred'])
    expect(ran).toEqual([])
  })

  it('passes other errors through as rejections', async () => {
    const res = await runBudgeted([1], new SubrequestBudget(45), 4, 0, async () => {
      throw new Error('db down')
    })
    expect(res[0].status).toBe('rejected')
  })
})
