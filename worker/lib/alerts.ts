import type { CheckState } from '../../shared/types'
import { formatDuration } from '../../shared/format'

/** One state change worth telling a human about. */
export interface AlertEvent {
  kind: 'problem' | 'recovery' | 'test'
  monitorName: string
  url: string
  state: CheckState
  previous: string
  error: string | null
  httpStatus: number | null
  responseMs: number | null
  at: number
  /** For recoveries: how long the incident lasted. */
  durationMs?: number | null
  statusPageUrl?: string
}

/** A pluggable alert destination. Add a new one by implementing this and listing it in `channelsFromEnv`. */
export interface AlertChannel {
  name: string
  send(event: AlertEvent): Promise<void>
}

export interface AlertEnv {
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
  ALERT_WEBHOOK_URL?: string
}

const EMOJI: Record<CheckState, string> = { up: '✅', degraded: '🟠', down: '🔴' }
const LABEL: Record<CheckState, string> = { up: 'UP', degraded: 'DEGRADED', down: 'DOWN' }
const COLOR: Record<CheckState, number> = { up: 0xa3e635, degraded: 0xf59e0b, down: 0xfb7185 }

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function alertTitle(e: AlertEvent): string {
  if (e.kind === 'test') return `🧪 Test alert from ${e.monitorName}`
  if (e.kind === 'recovery') return `${EMOJI.up} ${e.monitorName} recovered`
  return `${EMOJI[e.state]} ${e.monitorName} is ${LABEL[e.state]}`
}

function detailLines(e: AlertEvent): string[] {
  const lines: string[] = []
  if (e.kind === 'test') {
    lines.push('Alerts are configured correctly.')
    return lines
  }
  if (e.kind === 'recovery' && e.durationMs != null) lines.push(`Down for ${formatDuration(e.durationMs)}`)
  if (e.kind === 'problem' && e.error) lines.push(e.error)
  const facts: string[] = []
  if (e.httpStatus != null) facts.push(`HTTP ${e.httpStatus}`)
  if (e.responseMs != null) facts.push(`${e.responseMs} ms`)
  if (facts.length) lines.push(facts.join(' · '))
  return lines
}

/** Telegram message body (parse_mode HTML). */
export function formatTelegram(e: AlertEvent): string {
  const parts = [`<b>${escapeHtml(alertTitle(e))}</b>`]
  if (e.url) parts.push(escapeHtml(e.url))
  for (const l of detailLines(e)) parts.push(escapeHtml(l))
  if (e.statusPageUrl) parts.push(`<a href="${escapeHtml(e.statusPageUrl)}">Status page</a>`)
  return parts.join('\n')
}

/** Discord-compatible webhook JSON (also fine for anything that accepts arbitrary JSON). */
export function formatWebhook(e: AlertEvent) {
  const state = e.kind === 'recovery' ? 'up' : e.state
  return {
    username: 'Status',
    content: alertTitle(e),
    embeds: [
      {
        title: alertTitle(e),
        url: e.statusPageUrl || undefined,
        description: [e.url, ...detailLines(e)].filter(Boolean).join('\n'),
        color: COLOR[state],
        timestamp: new Date(e.at).toISOString(),
        fields: [
          { name: 'State', value: LABEL[state], inline: true },
          { name: 'Previous', value: e.previous.toUpperCase(), inline: true },
        ],
      },
    ],
  }
}

async function postJson(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

export function telegramChannel(token: string, chatId: string): AlertChannel {
  return {
    name: 'telegram',
    send: (e) =>
      postJson(`https://api.telegram.org/bot${token}/sendMessage`, {
        chat_id: chatId,
        text: formatTelegram(e),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
  }
}

export function webhookChannel(url: string): AlertChannel {
  return { name: 'webhook', send: (e) => postJson(url, formatWebhook(e)) }
}

/** Every channel whose secrets are set. No secrets = no channels = alerts silently skipped. */
export function channelsFromEnv(env: AlertEnv): AlertChannel[] {
  const out: AlertChannel[] = []
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) out.push(telegramChannel(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID))
  if (env.ALERT_WEBHOOK_URL) out.push(webhookChannel(env.ALERT_WEBHOOK_URL))
  return out
}

/** Sends to all channels; one failing channel doesn't stop the others. Returns per-channel errors. */
export async function dispatch(channels: AlertChannel[], e: AlertEvent): Promise<{ channel: string; error?: string }[]> {
  return Promise.all(
    channels.map(async (c) => {
      try {
        await c.send(e)
        return { channel: c.name }
      } catch (err) {
        console.error(`alert via ${c.name} failed`, err)
        return { channel: c.name, error: err instanceof Error ? err.message : String(err) }
      }
    }),
  )
}
