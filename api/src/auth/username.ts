import type { Prisma } from '../generated/prisma/client.js'

/** After a change of username, the old one is kept for whoever had it for this many days. */
export const HELD_DAYS = 14

/** Who had this username until not long ago, if anyone. */
export const keptFor = (username: string) => ({ oldUsername: username, renamedAt: { gt: new Date(Date.now() - HELD_DAYS * 24 * 60 * 60_000) } }) satisfies Prisma.UserWhereInput
