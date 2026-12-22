import { db } from '../db.js'
import { Prisma } from '../generated/prisma/client.js'
import { photoPath } from '../walls/photos.js'

/** Someone as the admin sees them beside a note: friends-only walls and anonymous notes hide nothing here. */
export const seenPerson = { select: { id: true, username: true, name: true, photoKey: true, status: true, suspendedUntil: true, createdAt: true, deletedAt: true } } satisfies Prisma.UserDefaultArgs
type Seen = Prisma.UserGetPayload<typeof seenPerson>

export const personView = (u: Seen) => ({
  username: u.username,
  name: u.name,
  photo: photoPath(u.photoKey),
  status: u.status.toLowerCase(),
  until: u.suspendedUntil?.getTime() ?? null,
  joinedAt: u.createdAt.getTime(),
  deleted: !!u.deletedAt,
})

/** How many reports there are on notes each of these people pinned. */
export async function reportsAgainst(ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const rows = await db.$queryRaw<{ id: string; n: bigint }[]>`
    SELECT n.authorId AS id, COUNT(*) AS n FROM Report r JOIN Note n ON n.id = r.noteId
    WHERE n.authorId IN (${Prisma.join([...new Set(ids)])}) GROUP BY n.authorId`
  return new Map(rows.map((r) => [r.id, Number(r.n)]))
}
