import { Router } from 'express'
import { db, transact } from '../db.js'
import { Prisma, type User } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { limit, unlimit } from '../limit.js'
import { sendMail } from '../mail.js'
import { backSoon, getSite } from '../site/settings.js'
import { dropPhoto, photoPath } from '../walls/photos.js'
import { startTopics } from '../walls/topics.js'
import { checkCode, findCode, newCode, spend } from './codes.js'
import { erase } from './erase.js'
import { checkPassword, hashPassword } from './password.js'
import { closeSession, mustActive, mustUser, openSession, userOf } from './session.js'
import { HELD_DAYS, keptFor } from './username.js'

/*
 * Signing up, in, and out.
 *
 * Sign-up keeps nothing until its last step: the web holds what was typed, the
 * code proves the email, and `complete` makes the account and its wall at once.
 * Whether an email has an account is never said to whoever asks, only by email.
 */
export const auth = Router()

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const USERNAME = /^[a-z0-9._]{3,20}$/
/** Would look official. The same list as RESERVED_USERNAMES in the web's admin/session.ts. The team account is `admin`. */
const RESERVED = new Set(['admin', 'pinnly', 'pako', 'support', 'help', 'staff', 'moderator', 'mod', 'team', 'official', 'root', 'system'])

const emailFrom = (v: string) => {
  const email = v.toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('email', "That email doesn't look right.")
  return email
}
const passwordFrom = (v: string) => {
  if (v.length < 8) throw bad('password', 'Use at least 8 characters.')
  if (v.length > 200) throw bad('password', 'Use 200 characters or fewer.')
  return v
}
const usernameFrom = (v: string) => {
  const username = v.toLowerCase().replace(/^@/, '')
  if (!USERNAME.test(username)) throw bad('username', 'Use 3 to 20 letters, numbers, dots or underscores.')
  return username
}
const taken = () => new HttpError(409, 'username_taken', 'Someone has that username. Try another.')

/** What the web may know about the signed-in person. */
const me = (u: User) => ({ name: u.name, username: u.username, email: u.email, photo: photoPath(u.photoKey) })

/** After signing in: who they are; the team account goes on to its 6-digit code instead. */
const welcome = (u: User) => (u.role === 'ADMIN' ? { ok: true, admin: true } : { ok: true, user: me(u) })

/** Free to take: by anyone, or by the one with this id, who may go back to the name they had. */
const isFree = async (username: string, id = '') => !RESERVED.has(username) && !(await db.user.findFirst({ where: { OR: [{ username }, { ...keptFor(username), id: { not: id } }] }, select: { id: true } }))
const isTaken = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'

/** Emails asked for: a few per address, and per visitor. */
const limitMail = (ip: string | undefined, email: string) => {
  limit(`mail-ip:${ip}`, 20, HOUR)
  limit(`mail:${email}`, 5, HOUR)
}

/** Send it without making the request wait: how long it takes would tell if there's an account. */
const post = (job: Promise<unknown>) => void job.catch((err) => console.error('email failed:', err))

auth.get('/me', async (req, res) => {
  const user = await userOf(req, res)
  res.set('cache-control', 'no-store').json({ ok: true, user: user ? me(user) : null })
})

auth.get('/username/:name', async (req, res) => {
  limit(`name:${req.ip}`, 120, MINUTE)
  res.json({ ok: true, free: await isFree(usernameFrom(req.params.name)) })
})

/** The team can pause sign-ups: every step of it, for everyone. */
auth.use('/signup', async (_req, _res, next) => {
  if (!(await getSite()).signups) throw new HttpError(403, 'signups', 'New sign-ups are paused for now. Please try again later.')
  next()
})

// Step 1: email and password. Also "Resend code".
auth.post('/signup/start', async (req, res) => {
  const email = emailFrom(text(req, 'email'))
  passwordFrom(text(req, 'password', false))
  limitMail(req.ip, email)
  const known = await db.user.findUnique({ where: { email }, select: { id: true } })
  if (known) {
    post(
      sendMail({
        to: email,
        subject: 'You already have a Pinnly wall',
        body: 'Someone, probably you, tried to sign up with this email. You already have an account: log in, or use "Forgot password?" to set a new password.\n\nIf it wasn\'t you, you can ignore this.',
      }),
    )
  } else {
    const code = await newCode(email, 'VERIFY_EMAIL')
    post(sendMail({ to: email, subject: `${code} is your Pinnly code`, body: `Your code is ${code}. It works for 10 minutes.\n\nIf you didn't ask for it, you can ignore this.` }))
  }
  res.json({ ok: true })
})

// Step 2: the code from the email.
auth.post('/signup/verify', async (req, res) => {
  const email = emailFrom(text(req, 'email'))
  limit(`code-ip:${req.ip}`, 30, 10 * MINUTE)
  await checkCode(email, 'VERIFY_EMAIL', text(req, 'code'))
  res.json({ ok: true })
})

// Steps 3 and 4: the wall's name and username, and the terms.
auth.post('/signup/complete', async (req, res) => {
  const email = emailFrom(text(req, 'email'))
  const password = passwordFrom(text(req, 'password', false))
  const username = usernameFrom(text(req, 'username'))
  const name = text(req, 'name').replace(/\s+/g, ' ')
  const terms = text(req, 'terms')
  if (!name || name.length > 60) throw bad('name', 'Use a name of 1 to 60 characters.')
  if (!terms || terms.length > 20 || req.body.agree !== true || req.body.age !== true) throw bad('terms', 'Agree to the terms to go on.')
  limit(`code-ip:${req.ip}`, 30, 10 * MINUTE)
  const codeId = await findCode(email, 'VERIFY_EMAIL', text(req, 'code'))
  if (!(await isFree(username))) throw taken()
  const passwordHash = await hashPassword(password)
  const now = new Date()
  let user: User
  try {
    user = await transact(async (tx) => {
      await spend(tx, codeId)
      return tx.user.create({
        data: { email, emailVerifiedAt: now, passwordHash, name, username, termsVersion: terms, termsAcceptedAt: now, ageConfirmedAt: now, wall: { create: { topics: { create: startTopics() } } } },
      })
    })
  } catch (err) {
    // Two people at once: the database lets only one have it, and the code is still good.
    if (isTaken(err)) throw taken()
    throw err
  }
  await openSession(req, res, user.id)
  res.status(201).json({ ok: true, user: me(user) })
})

auth.post('/login', async (req, res) => {
  const login = text(req, 'login').toLowerCase().replace(/^@/, '').slice(0, 254)
  const password = text(req, 'password', false)
  if (!login || !password || password.length > 200) throw bad('login', "That email or username and password don't match.")
  limit(`login-ip:${req.ip}`, 50, 15 * MINUTE)
  limit(`login:${req.ip}:${login}`, 10, 15 * MINUTE)
  const user = await db.user.findFirst({ where: login.includes('@') ? { email: login } : { username: login } })
  const right = await checkPassword(password, user?.passwordHash)
  if (!user || !right || user.deletedAt) throw new HttpError(401, 'login', "That email or username and password don't match.")
  if (user.status === 'BANNED') throw new HttpError(403, 'banned', 'This account was closed for breaking the rules.')
  if (user.role !== 'ADMIN' && (await getSite()).maintenance) throw backSoon()
  unlimit(`login:${req.ip}:${login}`)
  await openSession(req, res, user.id)
  res.json(welcome(user))
})

auth.post('/logout', async (req, res) => {
  await closeSession(req, res)
  res.json({ ok: true })
})

auth.post('/password/forgot', async (req, res) => {
  const email = emailFrom(text(req, 'email'))
  limitMail(req.ip, email)
  const user = await db.user.findUnique({ where: { email }, select: { deletedAt: true } })
  if (user && !user.deletedAt) {
    const code = await newCode(email, 'RESET_PASSWORD')
    post(sendMail({ to: email, subject: `${code} is your Pinnly code`, body: `Use ${code} to set a new password. It works for 10 minutes.\n\nIf you didn't ask for it, you can ignore this: your password stays the same.` }))
  }
  res.json({ ok: true })
})

auth.post('/password/reset', async (req, res) => {
  const email = emailFrom(text(req, 'email'))
  const password = passwordFrom(text(req, 'password', false))
  limit(`code-ip:${req.ip}`, 30, 10 * MINUTE)
  const codeId = await findCode(email, 'RESET_PASSWORD', text(req, 'code'))
  const passwordHash = await hashPassword(password)
  const user = await transact(async (tx) => {
    await spend(tx, codeId)
    const u = await tx.user.update({ where: { email }, data: { passwordHash } })
    // Whoever knew the old one is signed out, everywhere.
    await tx.session.deleteMany({ where: { userId: u.id } })
    return u
  })
  if (user.deletedAt || user.status === 'BANNED') throw new HttpError(403, 'banned', 'This account is closed.')
  await openSession(req, res, user.id)
  res.json(welcome(user))
})

/**
 * A new username. The old one stays theirs for a while, so links people have
 * still lead to them and not to someone else; until then they can go back to
 * it, but not on to another.
 */
auth.patch('/username', async (req, res) => {
  const user = await mustUser(req, res)
  mustActive(user, 'change your username')
  limit(`rename:${user.id}`, 20, HOUR)
  const username = usernameFrom(text(req, 'username'))
  if (username === user.username) return void res.json({ ok: true, user: me(user) })
  if (!(await isFree(username, user.id))) throw taken()
  try {
    const now = await transact(async (tx) => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`
      const u = await tx.user.findUniqueOrThrow({ where: { id: user.id } })
      const again = u.renamedAt ? u.renamedAt.getTime() + HELD_DAYS * 24 * HOUR : 0
      const back = username === u.oldUsername
      if (again > Date.now() && !back) {
        const days = Math.ceil((again - Date.now()) / (24 * HOUR))
        throw new HttpError(409, 'renamed', `You changed it not long ago. You can pick another in ${days} day${days === 1 ? '' : 's'}, or go back to @${u.oldUsername}.`)
      }
      return tx.user.update({ where: { id: u.id }, data: { username, ...(back ? { oldUsername: null, renamedAt: null } : { oldUsername: u.username, renamedAt: new Date() }) } })
    }, 'ReadCommitted')
    res.json({ ok: true, user: me(now) })
  } catch (err) {
    if (isTaken(err)) throw taken()
    throw err
  }
})

/** Delete your own account, for good: with the password, so a browser left open isn't enough. */
auth.post('/delete', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`delete:${user.id}`, 10, 15 * MINUTE)
  const password = text(req, 'password', false)
  if (user.passwordHash && (password.length > 200 || !(await checkPassword(password, user.passwordHash)))) throw new HttpError(403, 'password', "That's not your password.")
  if (text(req, 'confirm').toLowerCase().replace(/^@/, '') !== user.username) throw bad('confirm', 'Type your username to confirm.')
  const photo = await transact(async (tx) => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`
    return erase(tx, await tx.user.findUniqueOrThrow({ where: { id: user.id } }))
  })
  await dropPhoto(photo).catch((err) => console.error('photo not removed:', err))
  await closeSession(req, res)
  post(
    sendMail({
      to: user.email,
      subject: 'Your Pinnly account is deleted',
      body: "Your wall is taken down, and your name, email and photo are removed. Notes you pinned on other walls stay, without your name.\n\nThank you for being here.\n\nThe Pinnly team",
    }),
  )
  res.json({ ok: true })
})
