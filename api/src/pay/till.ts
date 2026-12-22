import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { HttpError } from '../http.js'

/*
 * Who takes the money. PayMongo, once its secret key is set: people pay on its
 * own page, so no card or wallet number ever reaches us. Without a key, in
 * development only, a pretend till: its page is ours and no money moves.
 */

export type Paid = { amount: number; ref: string; method: string | null; at: Date }
export type Till = {
  /** Kept with each payment; test money never looks like real money. */
  name: string
  /** A page to pay on. Asked twice with the same id, it's the same page. */
  open(o: { id: string; amount: number; what: string; done: string; cancel: string }): Promise<{ ref: string; url: string }>
  /** The payment made there, if there was one. */
  look(ref: string): Promise<Paid | null>
  /** Shut the page: no one can pay there anymore. */
  close(ref: string): Promise<void>
  /** Give the money back. Throws if it can't be. */
  refund(o: { payment: string; amount: number; note: string }): Promise<{ ref: string }>
}

/* ------------------------------------------------------------ PayMongo */

type Reply = { data?: { id: string; attributes: Record<string, unknown> }; errors?: { code?: string; detail?: string }[] }
type Payment = { id: string; attributes: { status: string; amount: number; paid_at?: number | null; source?: { type?: string } | null } }

/** What it said no to, in its words: for the team, never for people paying. */
export class Refused extends Error {
  override name = 'Refused'
}

export function paymongo(key: string, base = 'https://api.paymongo.com/v1'): Till {
  async function ask(path: string, attributes?: object, once?: string) {
    const res = await fetch(base + path, {
      method: attributes ? 'POST' : 'GET',
      headers: {
        authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        accept: 'application/json',
        ...(attributes ? { 'content-type': 'application/json' } : {}),
        ...(once ? { 'idempotency-key': once } : {}),
      },
      body: attributes ? JSON.stringify({ data: { attributes } }) : undefined,
      signal: AbortSignal.timeout(20_000),
    })
    const reply = (await res.json().catch(() => ({}))) as Reply
    if (res.ok) return reply.data
    throw new Refused(reply.errors?.map((e) => e.detail ?? e.code).join(' ') || `PayMongo answered ${res.status}`)
  }
  return {
    name: key.startsWith('sk_live_') ? 'PayMongo' : 'PayMongo test',
    async open({ id, amount, what, done, cancel }) {
      const made = await ask(
        '/checkout_sessions',
        {
          line_items: [{ name: what, amount, currency: 'PHP', quantity: 1 }],
          payment_method_types: (process.env.PAYMONGO_METHODS ?? 'gcash,paymaya,card').split(',').map((m) => m.trim()).filter(Boolean),
          description: `Pinnly: ${what}`,
          reference_number: id,
          success_url: done,
          cancel_url: cancel,
        },
        id,
      )
      const url = made?.attributes.checkout_url
      if (!made || typeof url !== 'string') throw new Refused('PayMongo gave no page to pay on')
      return { ref: made.id, url }
    },
    async look(ref) {
      const session = await ask(`/checkout_sessions/${encodeURIComponent(ref)}`)
      const payments = (session?.attributes.payments ?? []) as Payment[]
      const paid = payments.find((p) => p.attributes.status === 'paid')
      if (!paid) return null
      const { amount, source, paid_at } = paid.attributes
      return { amount, ref: paid.id, method: source?.type?.slice(0, 30) ?? null, at: paid_at ? new Date(paid_at * 1000) : new Date() }
    },
    close: async (ref) => void (await ask(`/checkout_sessions/${encodeURIComponent(ref)}/expire`, {})),
    async refund({ payment, amount, note }) {
      const made = await ask('/refunds', { amount, payment_id: payment, reason: 'others', notes: note.slice(0, 255) }, randomUUID())
      if (!made || made.attributes.status === 'failed') throw new Refused('PayMongo could not refund it')
      return { ref: made.id }
    },
  }
}

/** Whether PayMongo itself sent this: its header signs the time and the exact bytes with our webhook's secret. */
export function signedBy(secret: string, header: string, body: Buffer) {
  const part = Object.fromEntries(header.split(',').map((p) => p.trim().split('=', 2)))
  const ours = createHmac('sha256', secret).update(`${part.t}.`).update(body).digest('hex')
  // te signs test events, li live ones.
  return [part.te, part.li].some((theirs) => theirs?.length === ours.length && timingSafeEqual(Buffer.from(theirs), Buffer.from(ours)))
}

/* ------------------------------------------------------------ The pretend one */

const pretendPaid = new Map<string, Paid>()
const web = () => (process.env.WEB_URL ?? process.env.CORS_ORIGINS?.split(',')[0] ?? 'http://localhost:3000').trim().replace(/\/$/, '')
export const wallPage = (query: string) => `${web()}/wall?${query}`

export const pretend: Till = {
  name: 'Test till',
  open: async ({ id }) => ({ ref: `test_${id}`, url: `${web()}/pay/test?id=${id}` }),
  look: async (ref) => pretendPaid.get(ref) ?? null,
  close: async (ref) => void pretendPaid.delete(ref),
  refund: async () => ({ ref: `test_ref_${randomUUID()}` }),
}
export const pretendToPay = (ref: string, amount: number, method: string) => void pretendPaid.set(ref, { amount, ref: `test_pay_${randomUUID()}`, method, at: new Date() })

/* ------------------------------------------------------------ The one in use */

let chosen: Till | null | undefined
export function till(): Till | null {
  if (chosen !== undefined) return chosen
  const key = process.env.PAYMONGO_SECRET_KEY?.trim()
  const live = process.env.NODE_ENV === 'production'
  // Real money only where Pinnly really runs.
  if (key?.startsWith('sk_live_') && !live) throw new Error('PAYMONGO_SECRET_KEY is a live key: use the test one (sk_test_…) in development')
  return (chosen = key ? paymongo(key) : live ? null : pretend)
}
export function mustTill(): Till {
  const t = till()
  if (!t) throw new HttpError(503, 'pay_closed', "Payments aren't open yet. Try again soon.")
  return t
}
/** For tests: another till, or none; undefined goes back to the usual one. */
export const setTill = (t: Till | null | undefined) => void (chosen = t)
