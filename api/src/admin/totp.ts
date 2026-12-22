import { createHmac, randomBytes } from 'node:crypto'

/*
 * The 6-digit codes of an authenticator app (RFC 6238: SHA-1, 30 seconds),
 * what Google Authenticator and the others make from a shared secret.
 */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP = 30_000

export const newSecret = () => [...randomBytes(32)].map((b) => LETTERS[b % 32]).join('')

function bytesOf(secret: string) {
  const out: number[] = []
  let bits = 0
  let have = 0
  for (const c of secret) {
    bits = ((bits << 5) | LETTERS.indexOf(c)) & 0xffff
    have += 5
    if (have >= 8) out.push((bits >> (have -= 8)) & 0xff)
  }
  return Buffer.from(out)
}

export const stepAt = (ms: number) => Math.floor(ms / STEP)

export function codeAt(secret: string, step: number) {
  const time = Buffer.alloc(8)
  time.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', bytesOf(secret)).update(time).digest()
  const at = mac[19] & 0xf
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** Which step this code is for: now, or one either side for a clock that's off. Null if none. */
export function stepOf(secret: string, code: string, now = Date.now()) {
  const step = stepAt(now)
  return [step, step - 1, step + 1].find((s) => codeAt(secret, s) === code) ?? null
}
