import type { AdminMonitor, CheckSummary, IncidentPhase, MaintenanceInput, MonitorInput, StatusPayload } from '../../shared/types'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    cache: 'no-store',
    credentials: 'same-origin',
    ...init,
    headers: init.body ? { 'content-type': 'application/json', ...init.headers } : init.headers,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError((data as { error?: string }).error || `HTTP ${res.status}`, res.status)
  return data as T
}

const post = <T>(path: string, body: unknown = {}) => request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const api = {
  status: () => request<StatusPayload>('/api/status'),
  postIncidentUpdate: (id: number, phase: IncidentPhase, message: string) => post<{ id: number }>(`/api/admin/incidents/${id}/updates`, { phase, message }),
  scheduleMaintenance: (window: MaintenanceInput) => post<{ id: number }>('/api/admin/maintenance', window),
  cancelMaintenance: (id: number) => post<{ ok: true }>(`/api/admin/maintenance/${id}/cancel`),
  session: () => request<{ configured: boolean; authenticated: boolean }>('/api/admin/session'),
  login: (password: string) => post<{ ok: true }>('/api/admin/login', { password }),
  logout: () => post<{ ok: true }>('/api/admin/logout'),
  monitors: () => request<{ monitors: AdminMonitor[] }>('/api/admin/monitors'),
  createMonitor: (m: MonitorInput) => post<{ id: number }>('/api/admin/monitors', m),
  updateMonitor: (id: number, m: MonitorInput) =>
    request<{ ok: true }>(`/api/admin/monitors/${id}`, { method: 'PUT', body: JSON.stringify(m) }),
  deleteMonitor: (id: number) =>
    request<{ ok: true }>(`/api/admin/monitors/${id}`, { method: 'DELETE', headers: { 'content-type': 'application/json' } }),
  checkNow: (id: number) => post<{ check: CheckSummary }>(`/api/admin/monitors/${id}/check`),
  checkAll: () => post<{ checked: number }>('/api/admin/check-all'),
  checks: (id: number) => request<{ checks: CheckSummary[] }>(`/api/admin/monitors/${id}/checks`),
  testAlert: () => post<{ results: { channel: string; error?: string }[] }>('/api/admin/test-alert'),
}
