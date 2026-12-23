import type { Prisma, User } from '../generated/prisma/client.js'

/**
 * Delete an account, for good. The row, their notes and their payments stay,
 * without who they were (see User.deletedAt). Answers with the photo to drop
 * once this has gone through.
 */
export async function erase(tx: Prisma.TransactionClient, u: User) {
  const gone = `deleted.${u.id.slice(-12)}`
  await tx.emailCode.deleteMany({ where: { email: u.email } })
  await tx.session.deleteMany({ where: { userId: u.id } })
  await tx.friendship.deleteMany({ where: { OR: [{ requesterId: u.id }, { addresseeId: u.id }] } })
  await tx.teamMessage.deleteMany({ where: { userId: u.id } })
  await tx.teamNote.deleteMany({ where: { userId: u.id } })
  await tx.wall.updateMany({ where: { ownerId: u.id }, data: { bio: '', closed: true, friendsOnly: true } })
  await tx.user.update({
    where: { id: u.id },
    data: {
      name: 'Deleted account',
      username: gone,
      oldUsername: null,
      renamedAt: null,
      email: `${gone}@deleted.invalid`,
      emailVerifiedAt: null,
      passwordHash: null,
      googleId: null,
      photoKey: null,
      verifiedAt: null,
      deletedAt: new Date(),
    },
  })
  return u.photoKey
}
