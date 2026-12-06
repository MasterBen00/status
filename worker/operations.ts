import { INCIDENT_PHASES, type IncidentPhase, type IncidentUpdate, type MaintenanceInput, type MaintenanceWindow } from '../shared/types'

interface UpdateRow {
  id: number
  incident_id: number
  posted_at: number
  phase: IncidentPhase
  message: string
}

export async function updatesFor(db: D1Database, incidents: number[]): Promise<Map<number, IncidentUpdate[]>> {
  const grouped = new Map<number, IncidentUpdate[]>()
  if (!incidents.length) return grouped
  const { results } = await db.prepare(`SELECT * FROM incident_updates WHERE incident_id IN (${incidents.map(() => '?').join(',')}) ORDER BY posted_at, id`)
    .bind(...incidents).all<UpdateRow>()
  for (const row of results) {
    const items = grouped.get(row.incident_id) ?? []
    items.push({ id: row.id, postedAt: row.posted_at, phase: row.phase, message: row.message })
    grouped.set(row.incident_id, items)
  }
  return grouped
}

export async function addIncidentUpdate(db: D1Database, incident: number, input: unknown, now: number) {
  const fields = input as { phase?: unknown; message?: unknown } | null
  const phase = INCIDENT_PHASES.find((value) => value === fields?.phase)
  const message = typeof fields?.message === 'string' ? fields.message.trim() : ''
  if (!phase || !message || message.length > 2000) return { error: 'Choose a phase and enter an update of up to 2,000 characters.', status: 400 } as const
  const row = await db.prepare(`INSERT INTO incident_updates (incident_id, posted_at, phase, message)
    SELECT id, ?, ?, ? FROM incidents WHERE id = ? RETURNING id`).bind(now, phase, message, incident).first<{ id: number }>()
  if (!row) return { error: 'Incident not found.', status: 404 } as const
  return { id: row.id } as const
}

interface MaintenanceRow {
  id: number
  monitor_id: number
  monitor_name: string
  title: string
  message: string | null
  starts_at: number
  ends_at: number
  cancelled_at: number | null
}

const activeAt = 'starts_at <= ?1 AND ends_at > ?1 AND (cancelled_at IS NULL OR cancelled_at > ?1)'

export async function overlapsMaintenance(db: D1Database, monitor: number, startedAt: number, finishedAt: number) {
  return !!(await db.prepare(`SELECT 1 FROM maintenance_windows
    WHERE monitor_id = ?1 AND starts_at <= ?2 AND ends_at > ?3
      AND (cancelled_at IS NULL OR (cancelled_at > ?3 AND cancelled_at > starts_at))
    LIMIT 1`).bind(monitor, finishedAt, startedAt).first())
}

export async function activeMaintenanceIds(db: D1Database, now: number) {
  const { results } = await db.prepare(`SELECT DISTINCT monitor_id FROM maintenance_windows WHERE ${activeAt}`).bind(now).all<{ monitor_id: number }>()
  return new Set(results.map((row) => row.monitor_id))
}

export async function listMaintenance(db: D1Database, now: number): Promise<MaintenanceWindow[]> {
  const { results } = await db.prepare(`SELECT w.*, m.name AS monitor_name FROM maintenance_windows w JOIN monitors m ON m.id = w.monitor_id
    ORDER BY (ends_at > ?1 AND cancelled_at IS NULL) DESC,
      CASE WHEN ends_at > ?1 AND cancelled_at IS NULL THEN starts_at END ASC, starts_at DESC, w.id DESC LIMIT 60`)
    .bind(now).all<MaintenanceRow>()
  return results.map((r) => ({ id: r.id, monitorId: r.monitor_id, monitorName: r.monitor_name, title: r.title,
    message: r.message, startsAt: r.starts_at, endsAt: r.ends_at, cancelledAt: r.cancelled_at }))
}

export function validateMaintenance(input: unknown, now: number): { value: MaintenanceInput } | { error: string } {
  const b = input as Record<string, unknown> | null
  const monitorId = Number(b?.monitorId)
  const title = typeof b?.title === 'string' ? b.title.trim() : ''
  const message = typeof b?.message === 'string' ? b.message.trim() : ''
  const startsAt = b?.startsAt
  const endsAt = b?.endsAt
  if (!Number.isSafeInteger(monitorId) || monitorId < 1) return { error: 'Choose a monitor.' }
  if (!title || title.length > 120 || message.length > 2000) return { error: 'Enter a title up to 120 characters and details up to 2,000 characters.' }
  if (typeof startsAt !== 'number' || typeof endsAt !== 'number' || !Number.isSafeInteger(startsAt) || !Number.isSafeInteger(endsAt) ||
      startsAt < now || endsAt <= startsAt || endsAt - now > 366 * 86_400_000) {
    return { error: 'Choose a future start and an end after it, both within one year.' }
  }
  return { value: { monitorId, title, message: message || null, startsAt, endsAt } }
}

export async function scheduleMaintenance(db: D1Database, input: MaintenanceInput) {
  const { monitorId, title, message, startsAt, endsAt } = input
  return db.prepare(`INSERT INTO maintenance_windows (monitor_id, title, message, starts_at, ends_at)
    SELECT id, ?, ?, ?, ? FROM monitors WHERE id = ? RETURNING id`).bind(title, message, startsAt, endsAt, monitorId).first<{ id: number }>()
}
