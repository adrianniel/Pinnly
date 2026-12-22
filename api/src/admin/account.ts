import { hashPassword } from '../auth/password.js'
import { db } from '../db.js'
import { newSecret } from './totp.js'

/**
 * Make the team account, or start it over: a new password and authenticator
 * secret, signed out everywhere. It has no wall and no sign-up. Someone's own
 * account is never turned into it.
 */
export async function makeAdmin(email: string, password: string, username = 'admin') {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email doesn't look right.")
  if (password.length < 12 || password.length > 200) throw new Error('Use a password of 12 to 200 characters.')
  const secret = newSecret()
  const passwordHash = await hashPassword(password)
  const taken = await db.user.findFirst({ where: { OR: [{ email: email.toLowerCase() }, { username }], NOT: { username, role: 'ADMIN' } }, select: { id: true } })
  if (taken) throw new Error('That email already has a Pinnly account. Use another one for the team.')
  const data = { email: email.toLowerCase(), passwordHash, totpSecret: secret, totpLastStep: null, emailVerifiedAt: new Date() }
  const { id } = await db.user.upsert({ where: { username }, update: data, create: { ...data, username, name: 'Pinnly Admin', role: 'ADMIN' }, select: { id: true } })
  await db.session.deleteMany({ where: { userId: id } })
  return secret
}
