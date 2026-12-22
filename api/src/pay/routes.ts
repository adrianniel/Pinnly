import express, { Router } from 'express'
import { mustActive, mustUser } from '../auth/session.js'
import { db, transact } from '../db.js'
import { HERE } from '../friends/pair.js'
import { Prisma, type Purchase, type User, type WallSide } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { limit } from '../limit.js'
import { getSite } from '../site/settings.js'
import { lockWall, type Tx } from '../walls/view.js'
import { deliver, refundFailed, settle, sidesOf, WHAT } from './deliver.js'
import { mustTill, pretend, pretendToPay, signedBy, till, wallPage } from './till.js'

/* Paying for a Wall+ extension or a Reveal, and claiming the free ones friends bring. */
export const pay = Router()

const MINUTE = 60_000
/** A page to pay on is offered again this long, then a new one is made. */
const FRESH = 12 * 60 * MINUTE
/** Squares on one side, at most: the wall has to stay easy to get around. */
export const MOST_A_SIDE = 5
const SIDES: Record<string, WallSide> = { top: 'TOP', right: 'RIGHT', bottom: 'BOTTOM', left: 'LEFT' }

type For = { kind: 'WALL_EXTENSION'; side: WallSide; wallId: string } | { kind: 'REVEAL'; noteId: string }

/** What they're asking for, and that they can have it. */
async function wanted(tx: Tx, user: User, what: string, sideName: string, noteId: string): Promise<For> {
  const wall = await tx.wall.findUnique({ where: { ownerId: user.id }, select: { id: true } })
  if (!wall) throw new HttpError(404, 'wall', 'Open your wall first.')
  if (what === 'extension') {
    const side = Object.hasOwn(SIDES, sideName) ? SIDES[sideName] : null
    if (!side) throw bad('side', 'Pick a side of your wall.')
    if ((await sidesOf(tx, wall.id)).filter((s) => s === sideName).length >= MOST_A_SIDE) throw new HttpError(409, 'side_full', `Your wall is as long as it gets on that side (${MOST_A_SIDE} extensions). Pick another side.`)
    return { kind: 'WALL_EXTENSION', side, wallId: wall.id }
  }
  if (what !== 'reveal') throw bad('what', 'Choose an extension or a Reveal.')
  const note = await tx.note.findFirst({ where: { id: noteId, wallId: wall.id, deletedAt: null }, include: { reveal: { select: { id: true } }, author: { select: { deletedAt: true } } } })
  if (!note) throw new HttpError(404, 'note', 'That note is gone.')
  if (note.reveal) throw new HttpError(409, 'revealed', 'You already revealed who pinned this one.')
  if (!note.anonymous && !note.signedAs) throw bad('named', 'This note already says who pinned it.')
  // Told before paying: there'd be no name to show.
  if (note.author.deletedAt) throw new HttpError(409, 'gone', 'Whoever pinned this has deleted their account, so there is no one to reveal.')
  return { kind: 'REVEAL', noteId: note.id }
}

const view = (p: Purchase) => ({
  id: p.id,
  what: p.kind === 'REVEAL' ? 'reveal' : 'extension',
  side: p.side?.toLowerCase() ?? null,
  note: p.noteId,
  amount: p.amountCentavos / 100,
  status: p.status.toLowerCase(),
  given: !!p.deliveredAt && !p.takenBackAt,
  at: (p.paidAt ?? p.createdAt).toISOString(),
})

pay.use((_req, res, next) => {
  res.set('cache-control', 'no-store')
  next()
})

/** What you paid for, and the free ones you claimed. */
pay.get('/', async (req, res) => {
  const user = await mustUser(req, res)
  const rows = await db.purchase.findMany({ where: { userId: user.id, status: { in: ['PAID', 'REFUNDED'] } }, orderBy: [{ paidAt: 'desc' }, { id: 'desc' }], take: 100 })
  res.json({ ok: true, payments: rows.map(view) })
})

/** Start paying: answers with the page to pay on. One already started for the same thing is taken up again, so no one pays twice. */
pay.post('/checkout', async (req, res) => {
  const user = await mustUser(req, res)
  mustActive(user, 'buy anything')
  limit(`pay:${user.id}`, 20, 10 * MINUTE)
  const t = mustTill()
  const want = await wanted(db, user, text(req, 'what'), text(req, 'side'), text(req, 'note'))
  const site = await getSite()
  const amount = (want.kind === 'REVEAL' ? site.revealPrice : site.extensionPrice) * 100
  const fresh = { provider: t.name, amountCentavos: amount, createdAt: { gt: new Date(Date.now() - FRESH) } }
  const same = { userId: user.id, status: 'PENDING', ...want } satisfies Prisma.PurchaseWhereInput

  // An older one, or at another price: shut it, unless it turns out to be paid.
  for (const old of await db.purchase.findMany({ where: { ...same, NOT: fresh } })) {
    if ((await settle(old.id))?.status === 'PAID') return void res.json({ ok: true, paid: old.id })
    try {
      if (old.provider === t.name && old.providerRef) await t.close(old.providerRef)
      await db.purchase.updateMany({ where: { id: old.id, status: 'PENDING' }, data: { status: 'FAILED' } })
    } catch (err) {
      console.error('old checkout not closed:', err)
    }
  }

  const wallId = (await db.wall.findUniqueOrThrow({ where: { ownerId: user.id }, select: { id: true } })).id
  const p = await transact(async (tx) => {
    await lockWall(tx, wallId)
    return (await tx.purchase.findFirst({ where: { ...same, ...fresh }, orderBy: { createdAt: 'desc' } })) ?? (await tx.purchase.create({ data: { userId: user.id, amountCentavos: amount, provider: t.name, ...want } }))
  })
  if (p.checkoutUrl) {
    // Paid already, but the way back was missed.
    if ((await settle(p.id))?.status === 'PAID') return void res.json({ ok: true, paid: p.id })
    return void res.json({ ok: true, url: p.checkoutUrl })
  }
  try {
    const page = await t.open({ id: p.id, amount, what: WHAT[p.kind], done: wallPage(`pay=${p.id}`), cancel: wallPage(`pay=${p.id}&cancel=1`) })
    await db.purchase.update({ where: { id: p.id }, data: { providerRef: page.ref, checkoutUrl: page.url } })
    res.json({ ok: true, url: page.url })
  } catch (err) {
    console.error('checkout failed:', err)
    await db.purchase.deleteMany({ where: { id: p.id, providerRef: null } })
    throw new HttpError(502, 'pay_down', "We couldn't open the payment page. Nothing was charged. Try again in a bit.")
  }
})

/** Friends brought them a free one: claimed on the side, or the note, they picked. */
pay.post('/reward', async (req, res) => {
  const user = await mustUser(req, res)
  mustActive(user, 'claim rewards')
  limit(`reward:${user.id}`, 20, 10 * MINUTE)
  const what = text(req, 'what')
  const want = await wanted(db, user, what, text(req, 'side'), text(req, 'note'))
  const site = await getSite()
  const needs = want.kind === 'REVEAL' ? site.revealReward : site.extensionReward
  const has = await db.friendship.count({ where: { status: 'ACCEPTED', OR: [{ requesterId: user.id, addressee: HERE }, { addresseeId: user.id, requester: HERE }] } })
  if (has < needs) throw new HttpError(403, 'friends', `That one comes at ${needs} ${needs === 1 ? 'friend' : 'friends'}. You have ${has}.`)
  const wall = await db.wall.findUniqueOrThrow({ where: { ownerId: user.id }, select: { id: true } })
  try {
    const p = await transact(async (tx) => {
      await lockWall(tx, wall.id)
      const now = new Date()
      const made = await tx.purchase.create({ data: { userId: user.id, amountCentavos: 0, status: 'PAID', paidAt: now, provider: 'Reward', providerRef: rewardRef(what, user.id), ...want } })
      if (!(await deliver(tx, made))) throw new HttpError(409, 'changed', 'That changed just now. Try again.')
      return tx.purchase.findUniqueOrThrow({ where: { id: made.id } })
    }, 'ReadCommitted')
    res.json({ ok: true, payment: view(p) })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new HttpError(409, 'claimed', 'You already claimed that one.')
    throw err
  }
})
const rewardRef = (what: string, userId: string) => `reward:${what}:${userId}`

/** Which free ones they've had. */
export async function claimedBy(tx: Tx, userId: string) {
  const both = ['extension', 'reveal']
  const rows = await tx.purchase.findMany({ where: { providerRef: { in: both.map((w) => rewardRef(w, userId)) } }, select: { kind: true } })
  return rows.map((r) => (r.kind === 'REVEAL' ? 'reveal' : 'extension'))
}

async function own(user: User, id: string) {
  const p = await db.purchase.findFirst({ where: { id, userId: user.id } })
  if (!p) throw new HttpError(404, 'payment', 'There is no such payment.')
  return p
}

/* The pretend page: development only. */
pay.get('/test/:id', async (req, res) => {
  const p = await own(await mustUser(req, res), req.params.id)
  if (till() !== pretend || p.provider !== pretend.name) throw new HttpError(404, 'payment', 'There is no such payment.')
  res.json({ ok: true, payment: view(p) })
})
pay.post('/test/:id', async (req, res) => {
  const p = await own(await mustUser(req, res), req.params.id)
  if (till() !== pretend || p.provider !== pretend.name || p.status !== 'PENDING') throw new HttpError(409, 'payment', "This payment isn't open anymore.")
  pretendToPay(p.providerRef!, p.amountCentavos, text(req, 'method').slice(0, 30) || 'gcash')
  res.json({ ok: true })
})

/** Back from paying: is it through? */
pay.post('/:id/check', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`check:${user.id}`, 60, 10 * MINUTE)
  const p = await own(user, req.params.id)
  const now = await settle(p.id).catch((err) => {
    // The provider will tell us itself, on the webhook.
    console.error('payment not checked:', err)
    return p
  })
  res.json({ ok: true, payment: view(now ?? p) })
})

/**
 * PayMongo telling us something happened. It needs the bytes as sent, so it
 * comes before the JSON reader. What it says is only a hint: settle() asks
 * PayMongo itself. An error here makes it try again later.
 */
export const payHook = Router()
payHook.post('/', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET?.trim()
  if (!secret || !Buffer.isBuffer(req.body) || !signedBy(secret, req.get('paymongo-signature') ?? '', req.body)) throw new HttpError(401, 'signature', "That isn't signed by PayMongo.")
  type Thing = { id?: string; attributes?: { type?: string; status?: string; data?: Thing } }
  const event = (JSON.parse(req.body.toString('utf8')) as { data?: Thing }).data
  const about = event?.attributes?.data ?? event
  if (about?.id?.startsWith('cs_')) {
    const p = await db.purchase.findUnique({ where: { providerRef: about.id }, select: { id: true } })
    if (p) await settle(p.id)
  } else if (about?.id?.startsWith('ref_') && about.attributes?.status === 'failed') await refundFailed(about.id)
  res.json({ ok: true })
})
