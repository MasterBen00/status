import { mapSettled } from './pool'

/**
 * Workers Free allows 50 subrequests (outbound fetches) per invocation; past that, fetch()
 * throws. 45 leaves headroom. On Workers Paid the limit is far higher, so raise it there.
 */
export const DEFAULT_SUBREQUEST_BUDGET = 45

/** Subrequests set aside when a check starts: the first attempt plus the "down" retry. */
export const CHECK_RESERVE = 2

/** Thrown when a fetch can't be paid for. The check is deferred, never recorded as down. */
export class OutOfBudget extends Error {
  constructor() {
    super('Subrequest budget exhausted')
    this.name = 'OutOfBudget'
  }
}

/** Reads SUBREQUEST_BUDGET (a positive integer), falling back to the Free-plan default. */
export function budgetLimit(raw: string | undefined): number {
  const n = Math.floor(Number(raw))
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_SUBREQUEST_BUDGET
}

/** Subrequests held for one check. take() spends from what was reserved first, then from the shared pool. */
export class Lease {
  constructor(
    private readonly pool: SubrequestBudget | null,
    private held: number,
  ) {}

  take(n = 1): boolean {
    if (this.held >= n) {
      this.held -= n
      return true
    }
    if (this.pool && !this.pool.reserve(n - this.held)) return false
    this.held = 0
    return true
  }

  /** Gives back whatever wasn't spent. */
  release(): void {
    this.pool?.release(this.held)
    this.held = 0
  }
}

/** A lease that never runs out (manual checks from the admin page, one monitor at a time). */
export const unlimited = (): Lease => new Lease(null, Infinity)

/** What one check may spend: its own fetches and, kept apart so they're always there, its alert posts. */
export interface CheckLease {
  check: Lease
  alerts: Lease
}

/** The per-invocation subrequest budget that every outbound fetch in a check run draws from. */
export class SubrequestBudget {
  private used = 0

  constructor(readonly limit: number) {}

  get remaining(): number {
    return this.limit - this.used
  }

  reserve(n: number): boolean {
    if (n > this.remaining) return false
    this.used += n
    return true
  }

  release(n: number): void {
    this.used = Math.max(0, this.used - n)
  }

  /** Starts a check only if it can afford both attempts and an alert on every channel. */
  admit(alertCost: number): CheckLease | null {
    if (!this.reserve(CHECK_RESERVE + alertCost)) return null
    return { check: new Lease(this, CHECK_RESERVE), alerts: new Lease(this, alertCost) }
  }
}

interface Schedulable {
  id: number
  interval_minutes: number
  last_checked_at: number | null
}

/** How long past its due time a monitor is. Never-checked monitors are the most overdue. */
export function overdueMs(m: Schedulable, now: number): number {
  if (m.last_checked_at == null) return Infinity
  return now - (m.last_checked_at + m.interval_minutes * 60_000)
}

/**
 * Most overdue first (ties by id). A deferred monitor keeps its old last_checked_at, so it
 * only gets more overdue and moves ahead of the monitors that were checked: nobody starves.
 */
export function byMostOverdue<T extends Schedulable>(monitors: T[], now: number): T[] {
  return [...monitors].sort((a, b) => {
    const da = overdueMs(a, now)
    const db = overdueMs(b, now)
    if (da !== db) return da === Infinity ? -1 : db === Infinity ? 1 : db - da
    return a.id - b.id
  })
}

export type BudgetedOutcome = 'checked' | 'deferred'

/**
 * Runs `fn` over `items` in order with bounded concurrency, each with its own lease. Once the
 * budget can't start the next item (or an in-flight one runs dry), that item and every later one
 * are deferred, so the order (most overdue first) is respected.
 */
export async function runBudgeted<T>(
  items: T[],
  budget: SubrequestBudget,
  concurrency: number,
  alertCost: number,
  fn: (item: T, lease: CheckLease) => Promise<unknown>,
): Promise<PromiseSettledResult<BudgetedOutcome>[]> {
  let exhausted = false
  return mapSettled(items, concurrency, async (item): Promise<BudgetedOutcome> => {
    const lease = exhausted ? null : budget.admit(alertCost)
    if (!lease) {
      exhausted = true
      return 'deferred'
    }
    try {
      await fn(item, lease)
      return 'checked'
    } catch (err) {
      if (!(err instanceof OutOfBudget)) throw err
      exhausted = true
      return 'deferred'
    } finally {
      lease.check.release()
      lease.alerts.release()
    }
  })
}
