# Status

Uptime monitor and public status page for **baniamin.com** and its apps, served at
[status.baniamin.com](https://status.baniamin.com).

It checks each site on a schedule and records up/down, HTTP status, time to first byte, total
response time and the error text. A slow response counts as **degraded**: a 200 that takes 20 s
is a problem even though the site is technically up. When a site goes down or degraded it opens an
incident and sends an alert; when the site recovers it closes the incident and sends a recovery
message.

Everything runs as **one Cloudflare Worker**: the Vue SPA, the JSON API and the cron job. Data lives
in D1. There is no separate backend.

## Features

- **Checks**: GET or HEAD, per-monitor interval (1–60 min), timeout, slow threshold (default 3000 ms),
  optional expected status code, optional keyword the body must contain, and redirects on or off.
  A "down" result is retried once after 2 s before it is recorded, so one dropped connection doesn't open an incident.
- **Public status page**:
  - overall banner (operational / degraded / outage)
  - one row per monitor with its current state and uptime for 24 h, 7 d and 30 d
  - a 90-day bar strip, one bar per day coloured by the worst state that day; the tooltip shows uptime, incidents, average response time and number of checks
  - a 24 h response-time sparkline, with the slow threshold drawn as a dashed line
  - an incidents list
  - refreshes itself every 60 s
  - dark and light themes; works on phones
- **Incidents**: open on the first bad check and close on the first good one. They record their
  duration and escalate from degraded to down if things get worse.
- **Alerts**: Telegram plus a generic, Discord-compatible webhook. They fire on state changes, with a
  cooldown against flapping, and need two consecutive slow checks before a "degraded" alert. Channels are
  pluggable (`worker/lib/alerts.ts`). If no alert secrets are set, alerting is skipped quietly.
- **Admin** (`/admin`): a single password, kept in a Worker secret, with an HMAC-signed session cookie.
  You can add, edit, pause, resume and delete monitors, run a check now, check all, view the last 30 checks and send a test alert.
- **Retention**: raw checks are kept for 30 days, daily rollups for about 400 days and closed incidents for about 400 days.

## Architecture

```
                 ┌───────────────────── Cloudflare Worker "status" ─────────────────────┐
 browser ──────► │ static assets (Vue SPA, dist/client)      ← everything except /api/* │
                 │ Hono router  /api/status        (public, edge-cached 60 s)           │
                 │              /api/admin/*       (session cookie)                     │
 Cron Trigger ─► │ scheduled()  → runDueChecks → fetch due monitors, 4 at a time        │
  */5 * * * *    │                → checks / daily / incidents / monitors  (D1)         │
                 │                → alerts (Telegram, webhook) on state change          │
                 └──────────────────────────────────────────────────────────────────────┘
```

| Path | What |
| --- | --- |
| `src/` | Vue 3 + Tailwind v4 frontend (`pages/StatusPage.vue`, `pages/AdminPage.vue`, `components/`) |
| `worker/index.ts` | Hono app (API, auth) and the `scheduled` handler |
| `worker/checker.ts` | probing (`fetch` with timing), recording, retention |
| `worker/status.ts` | builds the public payload (5 queries) |
| `worker/lib/*` | pure logic, unit-tested: `evaluate` (up/degraded/down), `transitions` (incidents and alerts), `rollup` (days, uptime, bars, sparkline), `alerts` (formatting and channels), `session`, `validate` |
| `shared/` | types and formatters shared by the Worker and the SPA |
| `migrations/` | D1 schema and the seed list of monitors |
| `test/` | Vitest unit tests |

**Data model**: `monitors` holds the config plus the current state and the last alert. `checks` holds raw
results. `daily` holds per-day counters (total / up / degraded / down, response sum, worst state); it is
updated with an upsert on every check, so no separate rollup job is needed. `incidents` holds start, end,
severity and cause.

**Definitions**
- *Uptime %* is the share of checks that were not **down**. Degraded (slow) checks count as available,
  but they colour the day's bar amber and still open incidents and send alerts.
- *TTFB* is the time until `fetch()` resolves, which happens when the response headers arrive. *Response time* also includes reading the body.
  A check is degraded when either one is above the monitor's slow threshold.
- *Days* are bucketed in `STATUS_TIMEZONE` (default `Asia/Dhaka`).

**Free-plan budget**: 6 monitors every 5 min is 1,728 checks a day, or roughly 7k D1 row writes a day
(the limit is 100k). `/api/status` is cached at the edge for 60 s, and the cron and admin actions purge
that cache. One cron run uses one subrequest per due monitor, plus retries and alerts (the free-plan limit is 50), and runs at most 4 checks at a time because a Worker can only hold 6 connections open. It uses very little CPU, because waiting on the network doesn't count as CPU time.

## Same-zone checks (tools, present, drop on baniamin.com)

`status.baniamin.com` checks other hostnames on the same Cloudflare zone, which runs into a few quirks:

- By default, a Worker's `fetch()` to a hostname on its own zone does **not** go through the front door:
  - Workers attached by **Route** are skipped. Cloudflare's docs say "Routes cannot be the target of a same-zone `fetch()` call", so the request goes to the origin behind the route instead.
  - Workers on **Custom Domains** can be fetched from the same zone, but zone security features such as WAF and Bot Fight are not applied to those subrequests.
  - Either way, the monitor would not see what a visitor sees.
- This project sets the compatibility flag **`global_fetch_strictly_public`** in `wrangler.jsonc`. With it, every check is routed
  "as if [it] were made on the public Internet", through Cloudflare's front door. That means routes,
  Custom Domains, the proxy, cache rules and WAF all apply. This matters for `tools`, `present` and
  `drop`, which are Workers on `baniamin.com`, and for the proxied apex. That apex was where the
  ~20 s slowdown happened.
- Cache is bypassed on purpose (`cache: 'no-store'` and `cf.cacheTtlByStatus: { '100-599': -1 }`),
  so a cached HTML page can't hide a slow origin.
- **If you enable Bot Fight Mode or WAF rules** on baniamin.com, they can now challenge the monitor. The checks would then
  show 403 or 503 as down. Add a WAF skip rule for the user agent `BaniaminStatus/1.0`, or for requests from your Workers.
- Don't add `status.baniamin.com` as a monitor of itself. It would work, but it proves nothing.

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars          # ADMIN_PASSWORD=admin, SESSION_SECRET=… for local use
npm run db:migrate:local                # creates the local D1 in .wrangler/ and seeds the 6 monitors
npm run dev                             # http://localhost:5173: SPA + API + D1 in local workerd
```

To run the cron locally, open the scheduled endpoint that `@cloudflare/vite-plugin` exposes:

```bash
curl "http://localhost:5173/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*"
```

You can also sign in at `/admin` and use **Check now** or **Check all**.

Handy ways to simulate problems in the admin UI:
- **down**: add a monitor for `https://does-not-exist.invalid/`
- **slow**: set a monitor's "Slow above" to 50 ms
- **recovery**: change the setting back and press **Check now**; the incident closes and shows its duration

| Script | |
| --- | --- |
| `npm run dev` | Vite + local Worker (workerd) with hot reload |
| `npm run build` | typecheck (`vue-tsc -b`), then build the SPA (`dist/client`) and the Worker plus its deploy config (`dist/status/wrangler.json`) |
| `npm test` | unit tests (Vitest) |
| `npm run typecheck` | typecheck only |
| `npm run deploy` | `npm run build` + `wrangler deploy` |
| `npm run db:migrate:local` / `db:migrate:remote` | apply D1 migrations |
| `npm run cf-typegen` | regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |

## Deploy to Cloudflare

You need a Cloudflare account with `baniamin.com` on it. The free Workers plan is enough.

1. **Log in**
   ```bash
   npx wrangler login
   ```
2. **Create the database**, then paste the printed `database_id` into `wrangler.jsonc` under `d1_databases`. Commit that change.
   ```bash
   npx wrangler d1 create status-db
   ```
3. **Apply migrations.** This creates the tables and seeds the six monitors.
   ```bash
   npm run db:migrate:remote
   ```
4. **Set secrets.** Each command prompts for the value.
   ```bash
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put SESSION_SECRET        # any long random string, e.g. `openssl rand -hex 32`
   # optional alert channels:
   npx wrangler secret put TELEGRAM_BOT_TOKEN    # from @BotFather
   npx wrangler secret put TELEGRAM_CHAT_ID      # message your bot, then open https://api.telegram.org/bot<token>/getUpdates → chat.id
   npx wrangler secret put ALERT_WEBHOOK_URL     # e.g. a Discord channel webhook URL
   ```
   If the Worker doesn't exist yet, `wrangler secret put` offers to create it. You can also set the secrets after the first deploy in
   *Workers & Pages → status → Settings → Variables and Secrets*.
5. **Deploy**
   ```bash
   npm run deploy
   ```
6. **Cron schedule**: it is already in `wrangler.jsonc` (`"triggers": { "crons": ["*/5 * * * *"] }`) and is deployed with the Worker.
   Each monitor also has its own interval; the cron only decides how often due monitors are looked for. For 1-minute checks,
   change it to `* * * * *` (about 5× the D1 writes, still inside the free tier for a handful of monitors).
7. **Custom domain**: either uncomment `"routes": [{ "pattern": "status.baniamin.com", "custom_domain": true }]` in
   `wrangler.jsonc` and deploy again, or go to *Workers & Pages → status → Settings → Domains & Routes → Add → Custom domain →
   `status.baniamin.com`*. Cloudflare creates the DNS record and certificate.
8. Open `https://status.baniamin.com/admin`, sign in, and press **Test alert** to check the Telegram or webhook setup.

### Git-connected builds (Workers Builds)

If you connect the GitHub repo in the dashboard (*Workers & Pages → Create → Import a repository*), use:

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

Why this works, given the lesson from a sibling project where `npx wrangler deploy` ran without a Vite build and failed:

- `npm run build` writes `dist/status/wrangler.json` and a pointer to it in `.wrangler/deploy/config.json`. `wrangler deploy` then uses that pointer.
- `wrangler.jsonc` also has `"build": { "command": "npm run build:only" }` and `"assets": { "directory": "./dist/client" }`.
  So a **bare `npx wrangler deploy` on a clean checkout also works**: wrangler runs the Vite build first, then bundles
  `worker/index.ts` itself and uploads `dist/client`. This was verified with `wrangler deploy --dry-run` after deleting `dist/` and `.wrangler/`.
- The Vite plugin prints a harmless warning that `build` is ignored inside Vite.
- One caveat: after a local `npm run build`, a later bare `wrangler deploy` reuses that build as it is. Use `npm run deploy` locally so the build is always fresh.

Secrets aren't part of the build. Set them once, as in step 4.

## Configuration

`wrangler.jsonc` → `vars`:

| Var | Default | |
| --- | --- | --- |
| `STATUS_TIMEZONE` | `Asia/Dhaka` | IANA zone used for daily buckets |
| `ALERT_COOLDOWN_MINUTES` | `15` | minimum gap after any alert before the next problem alert for the same monitor |
| `PUBLIC_URL` | `https://status.baniamin.com` | linked from alerts |
| `SUBREQUEST_BUDGET` | `45` | outbound fetches allowed per cron run (each check attempt, retry, redirect hop and alert). Workers Free caps an invocation at 50 subrequests; monitors that don't fit are deferred to the next run (most overdue first, never marked down). Raise it on Workers Paid |

Secrets: `ADMIN_PASSWORD`, `SESSION_SECRET` (both required for `/admin`), and the optional
`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` and `ALERT_WEBHOOK_URL`.

To add another alert channel (Slack, email, …), implement `AlertChannel` in `worker/lib/alerts.ts` and return it from `channelsFromEnv`.

### How alerts are decided

- A **problem** alert is sent when a monitor is down, or degraded on two checks in a row, and that state hasn't been alerted yet.
  It is held back while the cooldown is running. If the problem is still there when the cooldown ends, it is sent then.
- A **recovery** alert is sent when a monitor comes back up after a problem alert. It includes how long the outage lasted.
- A blip that recovers inside the cooldown produces no messages. It still shows up in incidents and on the bars.

---

Made by [Baniamin Shams](https://baniamin.com).

## Licence

The code is open source under the [MIT licence](LICENSE).
