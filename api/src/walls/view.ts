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
  return {
    id: n.id,
    message: n.message,
    from: named ? n.author.username : null,
    fromName: named ? n.author.name : undefined,
    fromPhoto: named && !n.author.wall?.friendsOnly ? (photoPath(n.author.photoKey) ?? undefined) : undefined,
    name: n.anonymous ? undefined : (n.signedAs ?? (n.author.deletedAt ? 'Deleted account' : undefined)),
    // The clue is part of Wall+: a free wall only hears that there is one.
    hint: owner && plus && n.anonymous ? (n.hint ?? undefined) : undefined,
    hasHint: owner && n.anonymous && !!n.hint,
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
