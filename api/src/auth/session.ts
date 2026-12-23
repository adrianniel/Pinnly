import { createHash, randomBytes } from 'node:crypto'
import type { CookieOptions, Request, Response } from 'express'
import { db } from '../db.js'
import type { User } from '../generated/prisma/client.js'
import { HttpError } from '../http.js'

/*
 * Signed-in browsers. The cookie holds a random token that scripts on the page
 * can't read; the database keeps only its hash, so a leaked table signs no one in.
 */
const COOKIE = 'pinnly_session'
const DAY = 24 * 60 * 60 * 1000
const LASTS = 30 * DAY

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

const options = (): CookieOptions => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' })

function tokenOf(req: Request) {
  for (const part of (req.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === COOKIE) return part.slice(at + 1).trim()
  }
  return ''
}

/** Sign this browser in. */
export async function openSession(req: Request, res: Response, userId: string) {
  // One it already had is replaced, not left behind.
  await closeSession(req, res)
  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: { userId, tokenHash: hash(token), userAgent: req.get('user-agent')?.slice(0, 255), expiresAt: new Date(Date.now() + LASTS) },
  })
  res.cookie(COOKIE, token, { ...options(), maxAge: LASTS })
}

/** Sign this browser out. */
export async function closeSession(req: Request, res: Response) {
  const token = tokenOf(req)
  if (!token) return
  await db.session.deleteMany({ where: { tokenHash: hash(token) } })
  res.clearCookie(COOKIE, options())
}

/** This browser's session, whoever it's for, as the database has it. */
export async function sessionOf(req: Request) {
  const token = tokenOf(req)
  return token ? db.session.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } }) : null
}

/** Who's signed in on this browser, or null. The team account isn't anyone here: it only has the admin side (admin/session.ts). */
export async function userOf(req: Request, res: Response): Promise<User | null> {
  const token = tokenOf(req)
  if (!token) return null
  const s = await sessionOf(req)
  if (s?.user.role === 'ADMIN') return null
  if (!s || s.expiresAt <= new Date() || s.user.deletedAt || s.user.status === 'BANNED') {
    // The cookie stays: this may be a late request from before someone logged in here, and clearing it would sign them out.
    if (s) await db.session.deleteMany({ where: { id: s.id } })
    return null
  }
  // Used at least now and then: it goes on for another 30 days (written once a day at most).
  if (s.expiresAt.getTime() - Date.now() < LASTS - DAY) {
    await db.session.updateMany({ where: { id: s.id }, data: { expiresAt: new Date(Date.now() + LASTS) } })
    res.cookie(COOKIE, token, { ...options(), maxAge: LASTS })
  }
  return s.user
}

/** Who's signed in; refuses when no one is. */
export async function mustUser(req: Request, res: Response) {
  const user = await userOf(req, res)
  if (!user) throw new HttpError(401, 'signed_out', 'Log in first.')
  return user
}

/** Suspended accounts can look, and look after their own wall, but not reach other people. */
export function mustActive(user: User, what: string) {
  if (user.status === 'SUSPENDED' && (!user.suspendedUntil || user.suspendedUntil > new Date())) throw new HttpError(403, 'suspended', `Your account can't ${what} for now.`)
}
