import { Router } from 'express'
import { mustActive, mustUser } from '../auth/session.js'
import { db, transact } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { HttpError } from '../http.js'
import { limit } from '../limit.js'
import { photoPath } from '../walls/photos.js'
import { between, HERE } from './pair.js'

/*
 * Friends, and requests either way. Every change answers with all of them, so
 * the page shows what's true now. Only you see your lists.
 */
export const friends = Router()

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const person = { select: { name: true, username: true, photoKey: true, wall: { select: { friendsOnly: true } } } } satisfies Prisma.UserDefaultArgs
type Person = Prisma.UserGetPayload<typeof person>

/** A friends-only wall's photo shows to friends, not to someone still asking. */
const view = (p: Person, friend: boolean) => ({
  name: p.name,
  username: p.username,
  photo: friend || !p.wall?.friendsOnly ? photoPath(p.photoKey) : null,
})

async function whole(id: string, username: string) {
  const rows = await db.friendship.findMany({
    where: { OR: [{ requesterId: id, addressee: HERE }, { addresseeId: id, requester: HERE }] },
    include: { requester: person, addressee: person },
    orderBy: [{ acceptedAt: 'desc' }, { createdAt: 'desc' }],
  })
  const of = (list: typeof rows, friend = false) => list.map((r) => view(r.requesterId === id ? r.addressee : r.requester, friend))
  const waiting = rows.filter((r) => r.status === 'PENDING')
  return {
    ok: true,
    // Whose lists these are, for a page where someone else has logged in since.
    me: username,
    friends: of(
      rows.filter((r) => r.status === 'ACCEPTED'),
      true,
    ),
    incoming: of(waiting.filter((r) => r.addresseeId === id)),
    sent: of(waiting.filter((r) => r.requesterId === id)),
  }
}

async function other(username: string, myId: string) {
  const them = await db.user.findFirst({ where: { ...HERE, username: username.toLowerCase() }, select: { id: true } })
  if (!them) throw new HttpError(404, 'person', 'There is no one by that name.')
  if (them.id === myId) throw new HttpError(400, 'self', "That's you.")
  return them.id
}

/** One change at a time between two people: both asking at once makes one friendship, not two requests. */
const lockPair = (tx: Prisma.TransactionClient, a: string, b: string) => tx.$queryRaw`SELECT id FROM User WHERE id IN (${a}, ${b}) ORDER BY id FOR UPDATE`

friends.get('/', async (req, res) => {
  const user = await mustUser(req, res)
  res.set('cache-control', 'no-store').json(await whole(user.id, user.username))
})

/** Ask someone to be friends. If they had asked you already, that makes you friends. */
friends.post('/:username', async (req, res) => {
  const user = await mustUser(req, res)
  mustActive(user, 'add friends')
  const them = await other(req.params.username, user.id)
  limit(`ask:${user.id}`, 60, 60 * MINUTE)
  let counted = false
  await transact(async (tx) => {
    await lockPair(tx, user.id, them)
    const pair = await tx.friendship.findFirst({ where: between(user.id, them) })
    if (pair?.requesterId === them && pair.status === 'PENDING') await accept(tx, pair.id)
    if (pair) return
    // Taken back or declined, then asked again: a few times a day, not forever. Counted once, even if this runs again.
    if (!counted) limit(`ask:${user.id}:${them}`, 3, DAY)
    counted = true
    await tx.friendship.create({ data: { requesterId: user.id, addresseeId: them } })
  })
  res.json(await whole(user.id, user.username))
})

const accept = (tx: Prisma.TransactionClient, id: string) => tx.friendship.update({ where: { id }, data: { status: 'ACCEPTED', acceptedAt: new Date() } })

/** Accept their request. One they took back meanwhile isn't turned into one of yours. */
friends.post('/:username/accept', async (req, res) => {
  const user = await mustUser(req, res)
  mustActive(user, 'add friends')
  const them = await other(req.params.username, user.id)
  await transact(async (tx) => {
    await lockPair(tx, user.id, them)
    const pair = await tx.friendship.findFirst({ where: between(user.id, them) })
    if (pair?.status === 'ACCEPTED') return
    if (pair?.requesterId !== them) throw new HttpError(409, 'gone', 'They took that request back.')
    await accept(tx, pair.id)
  })
  res.json(await whole(user.id, user.username))
})

/** Unfriend, decline their request, or take yours back. The other person isn't told. */
friends.delete('/:username', async (req, res) => {
  const user = await mustUser(req, res)
  const them = await other(req.params.username, user.id)
  await db.friendship.deleteMany({ where: between(user.id, them) })
  res.json(await whole(user.id, user.username))
})
