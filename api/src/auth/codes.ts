import { createHash, randomInt } from 'node:crypto'
import { db, transact } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { HttpError } from '../http.js'

/*
 * The 6-digit codes sent by email. One works at a time per email and purpose,
 * for 10 minutes and 5 wrong tries.
 */
type Purpose = 'VERIFY_EMAIL' | 'RESET_PASSWORD'

const MINUTE = 60_000
const LASTS = 10 * MINUTE
/** Once checked at sign-up, there's this long to set up the wall and read the terms. */
const LASTS_CHECKED = 60 * MINUTE
const MAX_WRONG = 5

const hash = (email: string, purpose: Purpose, code: string) => createHash('sha256').update(`${purpose}:${email}:${code}`).digest('hex')

/** A new code for this email; any before it stop working. */
export async function newCode(email: string, purpose: Purpose) {
  const code = String(randomInt(1_000_000)).padStart(6, '0')
  const now = new Date()
  // Read committed: marking codes that aren't there would otherwise lock out everyone else's new ones.
  await transact(async (tx) => {
    await tx.emailCode.updateMany({ where: { email, purpose, usedAt: null }, data: { usedAt: now } })
    await tx.emailCode.create({ data: { email, purpose, codeHash: hash(email, purpose, code), expiresAt: new Date(now.getTime() + LASTS) } })
  }, 'ReadCommitted')
  return code
}

const wrong = () => new HttpError(400, 'code', "That code isn't right, or it has expired. Check it, or ask for a new one.")

/** The live code this matches, or it throws. A wrong try is counted before the answer, so racing tries can't slip by. */
async function match(email: string, purpose: Purpose, code: string) {
  const row = await db.emailCode.findFirst({
    where: { email, purpose, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  })
  if (!row) throw wrong()
  const counted = await db.emailCode.updateMany({ where: { id: row.id, attempts: { lt: MAX_WRONG } }, data: { attempts: { increment: 1 } } })
  if (!counted.count || row.codeHash !== hash(email, purpose, code)) throw wrong()
  // Right: this try doesn't count.
  await db.emailCode.update({ where: { id: row.id }, data: { attempts: { decrement: 1 } } })
  return row.id
}

/** Check a code without using it up: it's asked for again when the account is made. */
export async function checkCode(email: string, purpose: Purpose, code: string) {
  const id = await match(email, purpose, code)
  await db.emailCode.update({ where: { id }, data: { expiresAt: new Date(Date.now() + LASTS_CHECKED) } })
}

/** Find the code to use up. Pass its id to `spend` in the transaction that acts on it. */
export const findCode = match

/** Use a code up, once: a second request with the same one fails. */
export async function spend(tx: Prisma.TransactionClient, id: string) {
  const used = await tx.emailCode.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } })
  if (!used.count) throw wrong()
}
