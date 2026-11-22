import { describe, expect, it } from 'vitest'
import { decideTransition, overallState, type TransitionInput } from '../worker/lib/transitions'

const MIN = 60_000
const base: TransitionInput = {
  prev: 'up',
  next: 'up',
  openIncident: null,
  lastAlertState: null,
  lastAlertAt: null,
  now: 1_000 * MIN,
  cooldownMs: 15 * MIN,
}
const decide = (o: Partial<TransitionInput>) => decideTransition({ ...base, ...o })

describe('incidents', () => {
  it('does nothing while up', () => {
    expect(decide({})).toEqual({ incident: 'none', alert: null })
  })
  it('opens on the first bad check', () => {
    expect(decide({ next: 'down' }).incident).toBe('open')
    expect(decide({ next: 'degraded' }).incident).toBe('open')
  })
  it('escalates degraded to down, but never downgrades', () => {
    expect(decide({ prev: 'degraded', next: 'down', openIncident: 'degraded' }).incident).toBe('escalate')
    expect(decide({ prev: 'down', next: 'degraded', openIncident: 'down' }).incident).toBe('none')
  })
  it('closes on recovery', () => {
    expect(decide({ prev: 'down', next: 'up', openIncident: 'down' }).incident).toBe('close')
  })
})

describe('alerts', () => {
  it('alerts immediately when down (already retried)', () => {
    expect(decide({ next: 'down' }).alert).toBe('problem')
    expect(decide({ prev: 'unknown', next: 'down' }).alert).toBe('problem')
  })
  it('needs two slow checks in a row before a degraded alert', () => {
    expect(decide({ next: 'degraded' }).alert).toBeNull()
    expect(decide({ prev: 'degraded', next: 'degraded', openIncident: 'degraded' }).alert).toBe('problem')
  })
  it('does not repeat an alert for the same state', () => {
    expect(decide({ prev: 'down', next: 'down', openIncident: 'down', lastAlertState: 'down', lastAlertAt: base.now - 60 * MIN }).alert).toBeNull()
  })
  it('alerts on escalation from degraded to down, once the cooldown is over', () => {
    const o = { prev: 'degraded' as const, next: 'down' as const, openIncident: 'degraded' as const, lastAlertState: 'degraded' as const }
    expect(decide({ ...o, lastAlertAt: base.now - 5 * MIN }).alert).toBeNull()
    expect(decide({ ...o, lastAlertAt: base.now - 20 * MIN }).alert).toBe('problem')
  })
  it('sends a recovery only if the problem was alerted, regardless of cooldown', () => {
    expect(decide({ prev: 'down', next: 'up', openIncident: 'down', lastAlertState: 'down', lastAlertAt: base.now - MIN }).alert).toBe('recovery')
    expect(decide({ prev: 'degraded', next: 'up', openIncident: 'degraded', lastAlertState: null }).alert).toBeNull()
  })
  it('flapping: a re-failure inside the cooldown is held back, then reported late', () => {
    // down (alerted) -> up (recovery sent at t0) -> down again 2 min later: held back
    const t0 = base.now
    expect(decide({ prev: 'up', next: 'down', lastAlertState: 'up', lastAlertAt: t0, now: t0 + 2 * MIN }).alert).toBeNull()
    // it recovers again within the cooldown: nothing to say (last alerted state was 'up')
    expect(decide({ prev: 'down', next: 'up', openIncident: 'down', lastAlertState: 'up', lastAlertAt: t0, now: t0 + 7 * MIN }).alert).toBeNull()
    // still down after the cooldown -> reported now
    expect(decide({ prev: 'down', next: 'down', openIncident: 'down', lastAlertState: 'up', lastAlertAt: t0, now: t0 + 16 * MIN }).alert).toBe('problem')
    // still down after the cooldown and never told about 'degraded' -> alert now
    expect(decide({ prev: 'degraded', next: 'degraded', lastAlertState: 'down', lastAlertAt: t0, now: t0 + 16 * MIN }).alert).toBe('problem')
  })
})

describe('overallState', () => {
  it('reduces monitor states to a banner', () => {
    expect(overallState(['up', 'up'])).toBe('operational')
    expect(overallState(['up', 'degraded'])).toBe('degraded')
    expect(overallState(['degraded', 'down', 'up'])).toBe('outage')
    expect(overallState(['unknown', 'up'])).toBe('operational')
    expect(overallState(['unknown'])).toBe('unknown')
    expect(overallState([])).toBe('unknown')
  })
})
