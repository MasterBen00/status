import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { URL as NodeURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import type { StatusPayload } from '../shared/types'
import worker from '../worker/index'

const NOW = Date.parse('2026-10-01T12:00:00Z')

function fixture() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new NodeURL('../migrations/0001_init.sql', import.meta.url), 'utf8'))
  sqlite.exec(readFileSync(new NodeURL('../migrations/0011_incident_updates_and_maintenance.sql', import.meta.url), 'utf8'))
  const prepare = (sql: string, args: SQLInputValue[] = []) => ({
    bind: (...values: SQLInputValue[]) => prepare(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }),
  })
  const DB = { prepare, batch: async (statements: ReturnType<typeof prepare>[]) => statements.map((statement) => statement.run()) }
  const env = { DB, ADMIN_PASSWORD: 'fixture-password', SESSION_SECRET: 'fixture-secret', ALERT_WEBHOOK_URL: 'https://alerts.example.test' }
  let cookie = ''
  async function call(path: string, method = 'GET', data?: object) {
    const res = await worker.fetch(new Request(`https://status.example.test${path}`, {
      method, headers: { cookie, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined,
    }), env as unknown as Parameters<typeof worker.fetch>[1])
    if (path === '/api/admin/login') cookie = res.headers.get('set-cookie')?.split(';')[0] ?? ''
    return res
  }
  const login = () => call('/api/admin/login', 'POST', { password: 'fixture-password' })
  return { call, login, sqlite }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('counts only unplanned checks in the exact rolling 24-hour uptime window', async () => {
  const now = NOW + 5 * 60_000
  const cutoff = now - 86_400_000
  vi.useFakeTimers().setSystemTime(now)
  const { call, sqlite } = fixture()
  const record = sqlite.prepare('INSERT INTO checks (monitor_id, ts, state, planned) VALUES (1, ?, ?, ?)')
  record.run(cutoff - 1, 'up', 0)
  record.run(cutoff, 'down', 0)
  record.run(cutoff + 1, 'down', 0)
  record.run(now - 2, 'up', 0)
  record.run(now - 1, 'down', 1)
  record.run(now + 1, 'down', 0)

  const data = await (await call('/api/status')).json() as StatusPayload
  expect(data.monitors[0].uptime.d1).toBeCloseTo(100 / 3)
  expect(data.monitors[0].spark).toHaveLength(72)
})

it('only accepts incident notes from an operator and publishes them in timeline order', async () => {
  vi.useFakeTimers().setSystemTime(NOW)
  const { call, login, sqlite } = fixture()
  sqlite.prepare("INSERT INTO incidents (id, monitor_id, severity, started_at) VALUES (1, 1, 'down', ?)").run(NOW - 60_000)
  expect((await call('/api/admin/incidents/1/updates', 'POST', { phase: 'investigating', message: 'Investigating reports.' })).status).toBe(401)
  await login()
  expect((await call('/api/admin/incidents/1/updates', 'POST', { phase: 'investigating', message: 'Investigating reports.' })).status).toBe(201)
  expect((await call('/api/admin/incidents/1/updates', 'POST', { phase: 'monitoring', message: 'The fix is running.' })).status).toBe(201)
  const data = await (await call('/api/status')).json() as StatusPayload
  expect(data.incidents[0].updates.map((update) => update.message)).toEqual(['Investigating reports.', 'The fix is running.'])
})

it('counts a probe that overlaps maintenance as planned and alerts for a failure after the window', async () => {
  vi.useFakeTimers().setSystemTime(NOW)
  const fetchMock = vi.fn(async (url: string) => new Response(null, { status: url.startsWith('https://alerts.') ? 200 : 503 }))
  vi.stubGlobal('fetch', fetchMock)
  const { call, login, sqlite } = fixture()
  await login()
  const scheduled = await call('/api/admin/maintenance', 'POST', {
    monitorId: 1, startsAt: NOW + 6000, endsAt: NOW + 60_000, title: 'Planned deploy', message: 'Restarting the service.',
  })
  expect(scheduled.status).toBe(201)
  vi.setSystemTime(NOW + 5000)
  const during = call('/api/admin/monitors/1/check', 'POST', {})
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  await vi.advanceTimersByTimeAsync(2100)
  expect((await during).status).toBe(200)
  expect(sqlite.prepare('SELECT planned FROM checks WHERE monitor_id = 1').get()?.planned).toBe(1)
  expect(sqlite.prepare('SELECT count(*) AS n FROM incidents').get()?.n).toBe(0)
  expect(sqlite.prepare('SELECT count(*) AS n FROM daily').get()?.n).toBe(0)
  expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('https://alerts.'))).toHaveLength(0)
  const data = await (await call('/api/status')).json() as StatusPayload
  expect(data.maintenance[0].title).toBe('Planned deploy')
  expect(data.monitors[0].maintenance).toBe(true)
  expect(data.monitors[0].uptime.d1).toBeNull()

  vi.setSystemTime(NOW + 60_000)
  const after = call('/api/admin/monitors/1/check', 'POST', {})
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  await vi.advanceTimersByTimeAsync(2100)
  expect((await after).status).toBe(200)
  expect(sqlite.prepare('SELECT down FROM daily WHERE monitor_id = 1').get()?.down).toBe(1)
  expect(sqlite.prepare('SELECT count(*) AS n FROM incidents').get()?.n).toBe(1)
  expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('https://alerts.'))).toHaveLength(1)
})
