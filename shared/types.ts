// Types shared by the Worker (API) and the Vue frontend.

export type CheckState = 'up' | 'degraded' | 'down'
export type MonitorState = CheckState | 'unknown'
export type OverallState = 'operational' | 'degraded' | 'outage' | 'maintenance' | 'unknown'
export type DayState = CheckState | 'nodata'

export interface DayBar {
  day: string // YYYY-MM-DD in the status time zone
  state: DayState // worst state seen that day
  uptime: number | null // % of checks not down
  checks: number
  incidents: number
  avgMs: number | null
}

export interface SparkPoint {
  t: number // bucket start, epoch ms
  ms: number | null // average response time
  state: CheckState // worst state in the bucket
}

export interface PublicMonitor {
  id: number
  name: string
  host: string
  url: string
  state: MonitorState
  paused: boolean
  maintenance: boolean
  lastCheckedAt: number | null
  lastResponseMs: number | null
  slowMs: number
  uptime: { d1: number | null; d7: number | null; d30: number | null }
  days: DayBar[]
  spark: SparkPoint[]
}

export interface PublicIncident {
  id: number
  monitorId: number
  monitorName: string
  severity: CheckState
  startedAt: number
  endedAt: number | null
  durationMs: number
  cause: string | null
  updates: IncidentUpdate[]
}

export const INCIDENT_PHASES = ['investigating', 'identified', 'monitoring', 'resolved'] as const
export type IncidentPhase = typeof INCIDENT_PHASES[number]

export interface IncidentUpdate {
  id: number
  postedAt: number
  phase: IncidentPhase
  message: string
}

export interface MaintenanceInput {
  monitorId: number
  title: string
  message: string | null
  startsAt: number
  endsAt: number
}

export interface MaintenanceWindow extends MaintenanceInput {
  id: number
  monitorName: string
  cancelledAt: number | null
}

export interface StatusPayload {
  generatedAt: number
  timezone: string
  overall: OverallState
  monitors: PublicMonitor[]
  incidents: PublicIncident[]
  maintenance: MaintenanceWindow[]
}

/** Editable monitor fields (admin form). */
export interface MonitorInput {
  name: string
  url: string
  method: 'GET' | 'HEAD'
  intervalMinutes: number
  timeoutMs: number
  slowMs: number
  expectedStatus: number | null
  keyword: string | null
  followRedirects: boolean
  paused: boolean
  sortOrder: number
}

export interface AdminMonitor extends MonitorInput {
  id: number
  state: MonitorState
  lastCheckedAt: number | null
  lastChangeAt: number | null
  lastCheck: CheckSummary | null
}

export interface CheckSummary {
  ts: number
  state: CheckState
  httpStatus: number | null
  responseMs: number | null
  ttfbMs: number | null
  error: string | null
  planned?: boolean
}
