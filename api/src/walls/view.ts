import type { NoteColor, Prisma } from '../generated/prisma/client.js'
import type { db } from '../db.js'
import { photoPath } from './photos.js'

/*
 * What a note looks like to whoever is asking. Who pinned an anonymous note,
 * or one signed with another name, never leaves the API: not to the wall's
 * owner, not to visitors. The database always knows (reports, the law, Reveal).
 */

export type Tx = Prisma.TransactionClient | typeof db

const seen = {
  author: { select: { username: true, name: true, photoKey: true, deletedAt: true, wall: { select: { friendsOnly: true } } } },
  topic: { select: { name: true } },
  reactions: { select: { emoji: true, userId: true } },
  reveal: { select: { id: true } },
} satisfies Prisma.NoteInclude

type Seen = Prisma.NoteGetPayload<{ include: typeof seen }>

/** The notes on a wall, oldest first. */
export const notesOf = (tx: Tx, wallId: string): Promise<Seen[]> =>
  tx.note.findMany({ where: { wallId, deletedAt: null }, include: seen, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })

type Viewer = { id: string | null; ownerId: string; plus: boolean }

export function noteView(n: Seen, { id, ownerId, plus }: Viewer) {
  const mine = n.authorId === id
  const named = !n.anonymous && !n.signedAs && !n.author.deletedAt
  const owner = id === ownerId
  const photo = n.author.wall?.friendsOnly ? undefined : (photoPath(n.author.photoKey) ?? undefined)
  return {
    id: n.id,
    message: n.message,
    from: named ? n.author.username : null,
    fromName: named ? n.author.name : undefined,
    fromPhoto: named ? photo : undefined,
    name: n.anonymous ? undefined : (n.signedAs ?? (n.author.deletedAt ? 'Deleted account' : undefined)),
    // The clue is part of Wall+: a free wall only hears that there is one.
    hint: owner && plus && n.anonymous ? (n.hint ?? undefined) : undefined,
    hasHint: owner && n.anonymous && !!n.hint,
    // Paid for (or a reward): who pinned it. Only the wall's owner is told.
    revealed: owner && n.reveal ? (n.author.deletedAt ? { username: null, name: 'Deleted account' } : { username: n.author.username, name: n.author.name, photo }) : undefined,
    topic: n.topic?.name,
    color: n.color.toLowerCase(),
    x: n.x,
    y: n.y,
    tilt: n.tilt,
    reaction: n.reactions.find((r) => r.userId === ownerId)?.emoji,
    mine,
    pinnedAt: n.createdAt.toISOString(),
  }
}

export const COLORS: Record<string, NoteColor> = { paper: 'PAPER', butter: 'BUTTER', kraft: 'KRAFT', ink: 'INK' }

/** One change to a wall at a time: two notes can't take the same spot at once. Call it first in the transaction. */
export const lockWall = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT id FROM Wall WHERE id = ${id} FOR UPDATE`
