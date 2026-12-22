import type { Prisma } from '../generated/prisma/client.js'
import { db } from '../db.js'

/** People who are here: not deleted, not banned, and not the team account. */
export const HERE = { deletedAt: null, status: { not: 'BANNED' }, role: 'USER' } satisfies Prisma.UserWhereInput

/** The row between two people, whoever asked. */
export const between = (a: string, b: string): Prisma.FriendshipWhereInput => ({
  OR: [
    { requesterId: a, addresseeId: b },
    { requesterId: b, addresseeId: a },
  ],
})

export const areFriends = async (a: string, b: string) => !!(await db.friendship.findFirst({ where: { status: 'ACCEPTED', ...between(a, b) }, select: { id: true } }))
