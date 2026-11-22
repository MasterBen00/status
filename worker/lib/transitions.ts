import type { CheckState, MonitorState, OverallState } from '../../shared/types'

export const SEVERITY: Record<CheckState, number> = { up: 0, degraded: 1, down: 2 }

export interface TransitionInput {
  /** Monitor state before this check. */
  prev: MonitorState
  /** Result of this check. */
  next: CheckState
  /** Severity of the currently open incident, if any. */
  openIncident: CheckState | null
  /** Last state we sent an alert for (null = never alerted). */
  lastAlertState: MonitorState | null
  lastAlertAt: number | null
  now: number
  cooldownMs: number
}

export type IncidentAction = 'none' | 'open' | 'escalate' | 'close'
export type AlertAction = null | 'problem' | 'recovery'

export interface TransitionDecision {
  incident: IncidentAction
  alert: AlertAction
}

export const isProblem = (s: MonitorState | null | undefined): s is 'degraded' | 'down' =>
  s === 'degraded' || s === 'down'

/**
 * Decides what to do with incidents and alerts after a check.
 *
 * Incidents are an honest record: they open on the first bad check and close on the
 * first good one (down checks are already retried once before we get here).
 *
 * Alerts compare against the *last alerted* state, so a problem that was suppressed by
 * the cooldown (which follows any alert, recoveries included, to tame flapping) is still
 * reported once the cooldown is over if it persists, and a recovery is only sent
 * if we previously told someone about the problem. A single slow check doesn't alert:
 * degraded needs two consecutive bad checks.
 */
export function decideTransition(i: TransitionInput): TransitionDecision {
  let incident: IncidentAction = 'none'
  if (isProblem(i.next)) {
    if (!i.openIncident) incident = 'open'
    else if (SEVERITY[i.next] > SEVERITY[i.openIncident]) incident = 'escalate'
  } else if (i.openIncident) {
    incident = 'close'
  }

  let alert: AlertAction = null
  if (isProblem(i.next)) {
    const alreadyAlerted = i.lastAlertState === i.next
    const confirmed = i.next === 'down' || isProblem(i.prev)
    const coolingDown = i.lastAlertAt != null && i.now - i.lastAlertAt < i.cooldownMs
    if (!alreadyAlerted && confirmed && !coolingDown) alert = 'problem'
  } else if (isProblem(i.lastAlertState)) {
    alert = 'recovery'
  }
  return { incident, alert }
}

/** Overall banner from the current state of all active monitors. */
export function overallState(states: MonitorState[]): OverallState {
  const known = states.filter((s) => s !== 'unknown')
  if (!known.length) return 'unknown'
  if (known.includes('down')) return 'outage'
  if (known.includes('degraded')) return 'degraded'
  return 'operational'
}
