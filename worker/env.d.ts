// Optional secrets (not in wrangler.jsonc, so `wrangler types` cannot see them).
interface Env {
  TELEGRAM_BOT_TOKEN?: string
  TELEGRAM_CHAT_ID?: string
  ALERT_WEBHOOK_URL?: string
}
