// Stateless admin sessions: cookie value = "<expiresAtMs>.<base64url HMAC-SHA256(expiresAtMs)>".

const enc = new TextEncoder()

function b64url(buf: ArrayBuffer): string {
  let s = ''
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmac(secret: string, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return crypto.subtle.sign('HMAC', key, enc.encode(data))
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

/** Compares a password without leaking length or content through timing (both sides hashed first). */
export async function checkPassword(given: string, expected: string, secret: string): Promise<boolean> {
  const [a, b] = await Promise.all([hmac(secret, given), hmac(secret, expected)])
  return safeEqual(b64url(a), b64url(b))
}

export async function createSession(secret: string, now: number, ttlMs: number): Promise<string> {
  const exp = String(now + ttlMs)
  return `${exp}.${b64url(await hmac(secret, exp))}`
}

export async function verifySession(token: string | undefined, secret: string, now: number): Promise<boolean> {
  if (!token) return false
  const [exp, sig] = token.split('.')
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return false
  return safeEqual(sig, b64url(await hmac(secret, exp)))
}
