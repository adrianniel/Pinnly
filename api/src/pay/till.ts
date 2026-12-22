import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../http.js'

/*
 * Who takes the money. SikatPay, once its key is set: people pay on its own
 * page with QR Ph, GCash or Maya, so no wallet details ever reach us. It has no
 * refunds: the team sends money back by hand. Without a key, in development
 * only, a pretend till: its page is ours and no money moves.
 */

export type Paid = { amount: number; ref: string; method: string | null; at: Date }
export type Till = {
  /** Kept with each payment; test money never looks like real money. */
  name: string
  /** A page to pay on. Asked twice with the same id, it's the same page. */
  open(o: { id: string; amount: number; what: string; done: string; cancel: string }): Promise<{ ref: string; url: string }>
  /** The payment made there, if there was one. */
  look(ref: string): Promise<Paid | null>
}

/* ------------------------------------------------------------ SikatPay */

type Reply = { id?: string; status?: string; amount?: number; method?: string | null; checkout_url?: string | null; paid_at?: string | null; error?: { code?: string; message?: string } }

export function sikatpay(key: string, base = 'https://payment.sikatpinoy.net/api/v1'): Till {
  /** `wait`: it wants its webhook answered within 8 seconds, and looking is part of that. */
  async function ask(path: string, wait: number, body?: object) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${key}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(wait),
    })
    const reply = (await res.json().catch(() => ({}))) as Reply
    if (!res.ok) throw new Error(`SikatPay answered ${res.status} ${reply.error?.code ?? ''}: ${reply.error?.message ?? 'no reason given'}`)
    return reply
  }
  return {
    name: isTest(key) ? 'SikatPay test' : 'SikatPay',
    async open({ id, amount, what, done, cancel }) {
      // The same order_id gives the same page back while it's open. The description must stay ours:
      // it freezes accounts over words it doesn't allow, so nothing people wrote goes in.
      const made = await ask('/payments', 20_000, { amount, order_id: id, description: `Pinnly: ${what}`, success_url: done, cancel_url: cancel })
      if (!made.id || !made.checkout_url) throw new Error('SikatPay gave no page to pay on')
      return { ref: made.id, url: made.checkout_url }
    },
    async look(ref) {
      const p = await ask(`/payments/${encodeURIComponent(ref)}`, 6_000)
      // What came in didn't match: SikatPay holds it and writes to the team itself.
      if (p.status === 'review') console.error(`SikatPay is reviewing payment ${ref}`)
      if (p.status !== 'paid' || typeof p.amount !== 'number') return null
      return { amount: p.amount, ref, method: p.method?.slice(0, 30) ?? null, at: p.paid_at ? new Date(p.paid_at) : new Date() }
    },
  }
}
const isTest = (key: string) => key.startsWith('mk_test_')

/** Whether SikatPay itself sent this, just now: its header signs the time and the exact bytes with our webhook's secret. */
export function signedBy(secret: string, header: string, body: Buffer) {
  const part = Object.fromEntries(header.split(',').map((p) => p.trim().split('=', 2)))
  if (!(Math.abs(Date.now() / 1000 - Number(part.t)) <= 300)) return false
  const ours = createHmac('sha256', secret).update(`${part.t}.`).update(body).digest('hex')
  return part.v1?.length === ours.length && timingSafeEqual(Buffer.from(part.v1), Buffer.from(ours))
}

/* ------------------------------------------------------------ The pretend one */

const pretendPaid = new Map<string, Paid>()
const web = () => (process.env.WEB_URL ?? process.env.CORS_ORIGINS?.split(',')[0] ?? 'http://localhost:3000').trim().replace(/\/$/, '')
export const wallPage = (query: string) => `${web()}/wall?${query}`

export const pretend: Till = {
  name: 'Test till',
  open: async ({ id }) => ({ ref: `test_${id}`, url: `${web()}/pay/test?id=${id}` }),
  look: async (ref) => pretendPaid.get(ref) ?? null,
}
export const pretendToPay = (ref: string, amount: number, method: string) => void pretendPaid.set(ref, { amount, ref: `test_pay_${randomUUID()}`, method, at: new Date() })

/* ------------------------------------------------------------ The one in use */

let chosen: Till | null | undefined
export function till(): Till | null {
  if (chosen !== undefined) return chosen
  const key = process.env.SIKATPAY_KEY?.trim()
  const live = process.env.NODE_ENV === 'production'
  // Real money only where Pinnly really runs, and there nothing for pretend money.
  if (key && !isTest(key) && !live) throw new Error('SIKATPAY_KEY is a live key: use the test one (mk_test_…) in development')
  if (key && isTest(key) && live) {
    console.error('SIKATPAY_KEY is a test key, so payments stay closed: it would give things away')
    return (chosen = null)
  }
  return (chosen = key ? sikatpay(key) : live ? null : pretend)
}
export function mustTill(): Till {
  const t = till()
  if (!t) throw new HttpError(503, 'pay_closed', "Payments aren't open yet. Try again soon.")
  return t
}
/** For tests: another till, or none; undefined goes back to the usual one. */
export const setTill = (t: Till | null | undefined) => void (chosen = t)
