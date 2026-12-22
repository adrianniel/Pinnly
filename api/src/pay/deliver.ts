import type { Prisma, Purchase, WallSide } from '../generated/prisma/client.js'
import { db, transact } from '../db.js'
import { HttpError } from '../http.js'
import { sendMail } from '../mail.js'
import { outside, type Side } from '../walls/space.js'
import { lockWall, type Tx } from '../walls/view.js'
import { till } from './till.js'

/*
 * What a payment gives: another square of wall, or who pinned a note. Given
 * once the provider itself says it was paid, never on the browser's word; and
 * taken back with a refund.
 */

/** Extensions someone has now. */
export const STANDING = { kind: 'WALL_EXTENSION', side: { not: null }, deliveredAt: { not: null }, takenBackAt: null } satisfies Prisma.PurchaseWhereInput
/** To include with a wall: see sidesFrom. */
export const itsSides = { where: STANDING, select: { side: true }, orderBy: [{ deliveredAt: 'asc' }, { id: 'asc' }] } satisfies Prisma.Wall$purchasesArgs
export const sidesFrom = (rows: { side: WallSide | null }[]) => rows.map((p) => p.side!.toLowerCase() as Side)
export const sidesOf = async (tx: Tx, wallId: string) => sidesFrom(await tx.purchase.findMany({ ...itsSides, where: { ...STANDING, wallId } }))

export const WHAT = { WALL_EXTENSION: 'Wall+ extension', REVEAL: 'Reveal' } as const
export const pesos = (centavos: number) => `₱${(centavos / 100).toLocaleString('en-US')}`

/** The wall this is about, locked; then the payment, as it is now. */
async function lock(tx: Prisma.TransactionClient, p: Purchase) {
  const wallId = p.wallId ?? (p.noteId && (await tx.note.findUnique({ where: { id: p.noteId }, select: { wallId: true } }))?.wallId)
  if (wallId) await lockWall(tx, wallId)
  await tx.$queryRaw`SELECT id FROM Purchase WHERE id = ${p.id} FOR UPDATE`
  return tx.purchase.findUniqueOrThrow({ where: { id: p.id } })
}

/** Give what was paid for. False when it can't be: the note or the wall is gone, or the note was revealed already. */
export async function deliver(tx: Prisma.TransactionClient, p: Purchase): Promise<boolean> {
  if (p.kind === 'WALL_EXTENSION') {
    if (!p.wallId || !p.side) return false
    await tx.wall.update({ where: { id: p.wallId }, data: { extensions: { increment: 1 } } })
  } else {
    const note = p.noteId && p.userId ? await tx.note.findFirst({ where: { id: p.noteId, deletedAt: null, wall: { ownerId: p.userId }, reveal: null }, select: { id: true } }) : null
    if (!note) return false
    await tx.reveal.create({ data: { noteId: note.id, purchaseId: p.id } })
  }
  await tx.purchase.update({ where: { id: p.id }, data: { deliveredAt: p.deliveredAt ?? new Date(), takenBackAt: null } })
  return true
}

async function takeBack(tx: Prisma.TransactionClient, p: Purchase) {
  if (!p.deliveredAt || p.takenBackAt) return
  if (p.kind === 'WALL_EXTENSION' && p.wallId) {
    const left = await sidesOf(tx, p.wallId)
    left.splice(left.lastIndexOf(p.side!.toLowerCase() as Side), 1)
    const wall = await tx.wall.findUniqueOrThrow({ where: { id: p.wallId }, include: { notes: { where: { deletedAt: null } } } })
    const there = outside(wall.notes, { x: wall.photoX, y: wall.photoY }, wall.bio, left)
    if (there) throw new HttpError(409, 'in_use', `That part of their wall is in use (${there}). Let them keep it, or ask them to clear it first.`)
    await tx.wall.update({ where: { id: p.wallId }, data: { extensions: { decrement: 1 } } })
  }
  if (p.kind === 'REVEAL') await tx.reveal.deleteMany({ where: { purchaseId: p.id } })
  await tx.purchase.update({ where: { id: p.id }, data: { takenBackAt: new Date() } })
}

/**
 * Ask the provider whether it's been paid, and if so give what it's for, once,
 * however many ask at the same time. One we had given up on still counts.
 */
export async function settle(id: string): Promise<Purchase | null> {
  const p = await db.purchase.findUnique({ where: { id } })
  if (!p?.providerRef || (p.status !== 'PENDING' && p.status !== 'FAILED')) return p
  const t = till()
  if (t?.name !== p.provider) return p
  const paid = await t.look(p.providerRef)
  if (!paid) return p
  const first = await transact(async (tx) => {
    const now = await lock(tx, p)
    if (now.status !== 'PENDING' && now.status !== 'FAILED') return false
    const wrong = paid.amount !== now.amountCentavos
    const given = !wrong && (await deliver(tx, now))
    await tx.purchase.update({
      where: { id },
      data: {
        // What really came in is what the books say.
        status: 'PAID',
        amountCentavos: paid.amount,
        paidAt: paid.at,
        paymentRef: paid.ref,
        method: paid.method,
        trouble: given ? null : wrong ? `Paid ${pesos(paid.amount)} instead of ${pesos(now.amountCentavos)}, so nothing was given. Refund it.` : "Paid, but it couldn't be given: what it's for is gone or was revealed already. Refund it.",
      },
    })
    return true
  }, 'ReadCommitted')
  const now = await db.purchase.findUnique({ where: { id }, include: { user: { select: { email: true } } } })
  if (first && now?.user)
    void sendMail({
      to: now.user.email,
      subject: `Your Pinnly receipt: ${WHAT[now.kind]}`,
      body: `Thank you! We got your payment.\n\n${WHAT[now.kind]}: ${pesos(now.amountCentavos)}, one-time\nReference: ${now.id}\n\n${now.trouble ? "We couldn't add it to your wall, so the team will send your money back." : "It's on your wall now."}\n\nThe Pinnly team`,
    }).catch((err) => console.error('receipt failed:', err))
  return now
}

/** Give the money back; `keep`: they keep what it was for. `also` runs with the change (the team's log). */
export async function refund(id: string, keep: boolean, why: string, also: (tx: Prisma.TransactionClient, p: Purchase) => Promise<unknown>) {
  const p = await db.purchase.findUnique({ where: { id } })
  if (!p) throw new HttpError(404, 'payment', 'There is no such payment.')
  const t = till()
  if (p.status !== 'PAID') throw new HttpError(409, 'changed', "That payment can't be refunded: it isn't paid, or it was refunded already.")
  if (!p.amountCentavos || !p.paymentRef) throw new HttpError(409, 'free', 'Nothing was paid for this one, so there is nothing to give back.')
  if (t?.name !== p.provider) throw new HttpError(409, 'till', `This was paid through ${p.provider}, which isn't set up now. Refund it there.`)

  // Ours first, so a second click finds it done; put back if the provider says no.
  const had = await transact(async (tx) => {
    const now = await lock(tx, p)
    if (now.status !== 'PAID') throw new HttpError(409, 'changed', 'That payment was refunded already.')
    if (!keep) await takeBack(tx, now)
    await tx.purchase.update({ where: { id }, data: { status: 'REFUNDED', refundedAt: new Date(), trouble: `The refund was started but not confirmed. Check it on ${p.provider}.` } })
    return now
  }, 'ReadCommitted')
  let ref: string
  try {
    ref = (await t.refund({ payment: p.paymentRef, amount: p.amountCentavos, note: why })).ref
  } catch (err) {
    console.error('refund failed:', err)
    // No answer isn't a no: it may have gone through, so it stays marked for the team to check.
    if (!(err instanceof Error && err.name === 'Refused')) throw new HttpError(502, 'pay_down', `${p.provider} didn't answer. Check there whether the refund went through.`)
    await transact(async (tx) => {
      const now = await lock(tx, p)
      if (now.takenBackAt && !had.takenBackAt) await deliver(tx, now)
      await tx.purchase.update({ where: { id }, data: { status: 'PAID', refundedAt: null, trouble: had.trouble } })
    }, 'ReadCommitted')
    throw new HttpError(502, 'refused', `${p.provider} didn't refund it: ${(err as Error).message}`)
  }
  await transact(async (tx) => {
    await tx.purchase.update({ where: { id }, data: { refundRef: ref, trouble: null } })
    await also(tx, p)
  })
}

/** The provider says later that a refund didn't go through after all: the team tries again. */
export const refundFailed = (ref: string) =>
  db.purchase.updateMany({ where: { refundRef: ref, status: 'REFUNDED' }, data: { status: 'PAID', refundedAt: null, refundRef: null, trouble: "The refund didn't go through. Refund it again." } })
