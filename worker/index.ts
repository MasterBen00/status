import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import type { MonitorInput } from '../shared/types'
import { checkMany, checkMonitor, cleanup, runDueChecks } from './checker'
import {
  deleteMonitor,
  getMonitor,
  insertMonitor,
  latestChecks,
  listMonitors,
  onPaused,
  toAdminMonitor,
  toCheckSummary,
  updateMonitor,
  type CheckRow,
} from './db'
import { channelsFromEnv, dispatch } from './lib/alerts'
import { checkPassword, createSession, verifySession } from './lib/session'
import { incidentFeed } from './lib/incident-feed'
import { validateMonitor } from './lib/validate'
import { buildStatus, publicIncidents } from './status'
import { addIncidentUpdate, scheduleMaintenance, validateMaintenance } from './operations'

type AppEnv = { Bindings: Env }
const app = new Hono<AppEnv>()

const SESSION_COOKIE = 'status_session'
const SESSION_TTL_MS = 7 * 86_400_000
const STATUS_CACHE_KEY = 'https://status.internal/api/status'

const adminConfigured = (env: Env) => !!(env.ADMIN_PASSWORD && env.SESSION_SECRET)
const isAdmin = async (c: Context<AppEnv>) =>
  adminConfigured(c.env) && verifySession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET, Date.now())

/** Edge cache for the public payload (60 s) so many open tabs don't hammer D1. */
const statusCache = () => (typeof caches !== 'undefined' ? caches.default : null)
const purgeStatusCache = async () => {
  await statusCache()?.delete(STATUS_CACHE_KEY)
}

app.onError((err, c) => {
  console.error(err)
  return c.json({ error: 'Internal error' }, 500)
})

// ---- Public -------------------------------------------------------------

app.get('/api/status', async (c) => {
  const cache = statusCache()
  const admin = await isAdmin(c) // the admin always gets fresh data
  if (cache && !admin) {
    const hit = await cache.match(STATUS_CACHE_KEY)
    if (hit) return new Response(hit.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'HIT' } })
  }
  const body = JSON.stringify(await buildStatus(c.env))
  if (cache) {
    const toCache = new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } })
    c.executionCtx.waitUntil(cache.put(STATUS_CACHE_KEY, toCache))
  }
  return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-cache': 'MISS' } })
})

app.get('/api/incidents.rss', async (c) => {
  const incidents = await publicIncidents(c.env.DB)
  const origin = c.env.PUBLIC_URL || new URL(c.req.url).origin
  return new Response(incidentFeed(incidents, origin), {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  })
})

// ---- Admin auth ---------------------------------------------------------

app.get('/api/admin/session', async (c) =>
  c.json({ configured: adminConfigured(c.env), authenticated: await isAdmin(c) }),
)

app.post('/api/admin/login', async (c) => {
  if (!adminConfigured(c.env)) return c.json({ error: 'Admin is not configured: set ADMIN_PASSWORD and SESSION_SECRET.' }, 503)
  const ip = c.req.header('cf-connecting-ip') ?? 'local'
  if (c.env.LOGIN_LIMITER) {
    const { success } = await c.env.LOGIN_LIMITER.limit({ key: ip })
    if (!success) return c.json({ error: 'Too many attempts. Try again in a minute.' }, 429)
  }
  const body = await c.req.json<{ password?: unknown }>().catch(() => ({}) as { password?: unknown })
  const password = typeof body.password === 'string' ? body.password : ''
  if (!(await checkPassword(password, c.env.ADMIN_PASSWORD, c.env.SESSION_SECRET))) {
    return c.json({ error: 'Wrong password' }, 401)
  }
  setCookie(c, SESSION_COOKIE, await createSession(c.env.SESSION_SECRET, Date.now(), SESSION_TTL_MS), {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Strict',
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
  })
  return c.json({ ok: true })
})

app.post('/api/admin/logout', (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

// Everything below needs a session. State-changing requests must be JSON, which (with the
// SameSite=Strict cookie) rules out cross-site form posts.
app.use('/api/admin/*', async (c, next) => {
  if (!(await isAdmin(c))) return c.json({ error: 'Unauthorized' }, 401)
  if (c.req.method !== 'GET' && !c.req.header('content-type')?.includes('application/json')) {
    return c.json({ error: 'Expected application/json' }, 415)
  }
  await next()
})

// ---- Admin: monitors ----------------------------------------------------

const idParam = (c: Context<AppEnv>) => {
  const id = Number(c.req.param('id'))
  return Number.isInteger(id) && id > 0 ? id : null
}

app.post('/api/admin/incidents/:id/updates', async (c) => {
  const id = idParam(c)
  if (!id) return c.json({ error: 'Incident not found.' }, 404)
  const result = await addIncidentUpdate(c.env.DB, id, await c.req.json().catch(() => null), Date.now())
  if ('error' in result) return c.json({ error: result.error }, result.status)
  await purgeStatusCache()
  return c.json({ id: result.id }, 201)
})

app.post('/api/admin/maintenance', async (c) => {
  const parsed = validateMaintenance(await c.req.json().catch(() => null), Date.now())
  if ('error' in parsed) return c.json({ error: parsed.error }, 400)
  const row = await scheduleMaintenance(c.env.DB, parsed.value)
  if (!row) return c.json({ error: 'Monitor not found.' }, 404)
  await purgeStatusCache()
  return c.json({ id: row.id }, 201)
})

app.post('/api/admin/maintenance/:id/cancel', async (c) => {
  const id = idParam(c)
  if (!id) return c.json({ error: 'Maintenance window not found.' }, 404)
  const now = Date.now()
  const result = await c.env.DB.prepare('UPDATE maintenance_windows SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL AND ends_at > ?')
    .bind(now, id, now).run()
  if (!result.meta.changes) return c.json({ error: 'This window is no longer scheduled or active.' }, 409)
  await purgeStatusCache()
  return c.json({ ok: true })
})

app.get('/api/admin/monitors', async (c) => {
  const [monitors, last] = await Promise.all([listMonitors(c.env.DB), latestChecks(c.env.DB)])
  return c.json({ monitors: monitors.map((m) => toAdminMonitor(m, last.get(m.id) ?? null)) })
})

app.post('/api/admin/monitors', async (c) => {
  const parsed = validateMonitor(await c.req.json().catch(() => null))
  if ('error' in parsed) return c.json({ error: parsed.error }, 400)
  const id = await insertMonitor(c.env.DB, parsed.value, Date.now())
  await purgeStatusCache()
  return c.json({ id }, 201)
})

app.put('/api/admin/monitors/:id', async (c) => {
  const id = idParam(c)
  const existing = id ? await getMonitor(c.env.DB, id) : null
  if (!id || !existing) return c.json({ error: 'Not found' }, 404)
  const parsed = validateMonitor(await c.req.json().catch(() => null))
  if ('error' in parsed) return c.json({ error: parsed.error }, 400)
  const value: MonitorInput = parsed.value
  const now = Date.now()
  await updateMonitor(c.env.DB, id, value, now)
  if (value.paused && !existing.paused) await onPaused(c.env.DB, id, now)
  await purgeStatusCache()
  return c.json({ ok: true })
})

app.delete('/api/admin/monitors/:id', async (c) => {
  const id = idParam(c)
  if (!id || !(await getMonitor(c.env.DB, id))) return c.json({ error: 'Not found' }, 404)
  await deleteMonitor(c.env.DB, id)
  await purgeStatusCache()
  return c.json({ ok: true })
})

app.get('/api/admin/monitors/:id/checks', async (c) => {
  const id = idParam(c)
  if (!id) return c.json({ error: 'Not found' }, 404)
  const { results } = await c.env.DB.prepare('SELECT * FROM checks WHERE monitor_id = ? ORDER BY ts DESC LIMIT 30')
    .bind(id)
    .all<CheckRow>()
  return c.json({ checks: results.map(toCheckSummary) })
})

app.post('/api/admin/monitors/:id/check', async (c) => {
  const id = idParam(c)
  const m = id ? await getMonitor(c.env.DB, id) : null
  if (!m) return c.json({ error: 'Not found' }, 404)
  const check = await checkMonitor(c.env, m)
  await purgeStatusCache()
  return c.json({ check })
})

app.post('/api/admin/check-all', async (c) => {
  const monitors = (await listMonitors(c.env.DB)).filter((m) => !m.paused)
  const { checked, deferred } = await checkMany(c.env, monitors)
  await purgeStatusCache()
  return c.json({ checked, deferred })
})

app.post('/api/admin/test-alert', async (c) => {
  const channels = channelsFromEnv(c.env)
  if (!channels.length) return c.json({ error: 'No alert channel configured (TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID, or ALERT_WEBHOOK_URL).' }, 400)
  const results = await dispatch(channels, {
    kind: 'test',
    monitorName: 'Status',
    url: c.env.PUBLIC_URL,
    state: 'up',
    previous: 'up',
    error: null,
    httpStatus: null,
    responseMs: null,
    at: Date.now(),
    statusPageUrl: c.env.PUBLIC_URL,
  })
  return c.json({ results })
})

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))

export default {
  fetch: app.fetch,
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        const { checked, deferred } = await runDueChecks(env, controller.scheduledTime)
        await cleanup(env, Date.now())
        await purgeStatusCache()
        console.log(`[cron] checked ${checked} monitor(s), deferred ${deferred} to the next run`)
      })(),
    )
  },
} satisfies ExportedHandler<Env>
