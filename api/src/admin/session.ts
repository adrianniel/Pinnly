import type { Request, Response } from 'express'
import { closeSession, sessionOf } from '../auth/session.js'
import { db } from '../db.js'
import { HttpError } from '../http.js'
import { limit, unlimit } from '../limit.js'
import { stepOf } from './totp.js'

/*
 * Who may use the admin side: the team account, on a browser where its
 * password and then a code from the authenticator app went in. It shuts after
 * 30 minutes with nothing done, and after 12 hours whatever is done.
 */
const MINUTE = 60_000
export const IDLE = 30 * MINUTE
const LONGEST = 12 * 60 * MINUTE
/** The password is in: the code has this long to follow. */
const CODE_WAIT = 10 * MINUTE

type Session = NonNullable<Awaited<ReturnType<typeof sessionOf>>>
export type Admin = Session['user']

/** Whether the admin side is open on this browser, waiting for its code, or shut. Looking doesn't keep it open. */
export async function adminState(req: Request, res: Response): Promise<{ state: 'none' } | { state: 'code' | 'open'; session: Session }> {
  const session = await sessionOf(req)
  if (session?.user.role !== 'ADMIN') return { state: 'none' }
  const now = Date.now()
  const { adminSince, adminUntil, user } = session
  const live = session.expiresAt.getTime() > now && !user.deletedAt && user.status !== 'BANNED'
  if (live && adminSince && adminUntil && adminUntil.getTime() > now && adminSince.getTime() + LONGEST > now) return { state: 'open', session }
  if (live && !adminSince && session.createdAt.getTime() + CODE_WAIT > now) return { state: 'code', session }
  await closeSession(req, res)
  return { state: 'none' }
}

/** The admin, or it refuses. Every admin request goes through here, and starts the 30 minutes again. */
export async function mustAdmin(req: Request, res: Response): Promise<Admin> {
  const now = await adminState(req, res)
  if (now.state !== 'open') throw new HttpError(401, 'admin_out', 'Log in to the admin again.')
  const { session } = now
  if (session.adminUntil!.getTime() - Date.now() < IDLE - MINUTE) await db.session.updateMany({ where: { id: session.id }, data: { adminUntil: new Date(Date.now() + IDLE) } })
  return session.user
}

/** The second step: the code. Each works once, and wrong ones run out. */
export async function enterCode(req: Request, res: Response, code: string): Promise<Admin> {
  const now = await adminState(req, res)
  if (now.state !== 'code') throw new HttpError(401, 'admin_out', 'Log in first, then enter the code.')
  const { user, id } = now.session
  limit(`admin-code:${user.id}`, 5, 10 * MINUTE)
  const wrong = new HttpError(400, 'code', "That code isn't right. Use the newest one in your app.")
  const step = user.totpSecret ? stepOf(user.totpSecret, code) : null
  if (step === null) throw wrong
  const used = await db.user.updateMany({ where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } })
  if (!used.count) throw new HttpError(400, 'code', 'That code was used already. Wait for the next one.')
  unlimit(`admin-code:${user.id}`)
  await db.session.update({ where: { id }, data: { adminSince: new Date(), adminUntil: new Date(Date.now() + IDLE) } })
  return user
}
