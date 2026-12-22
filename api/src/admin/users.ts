import { Router } from 'express'
import { db, transact } from '../db.js'
import type { Prisma } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { dropPhoto, photoPath } from '../walls/photos.js'
import { log, logView, seenLog, tellThem } from './log.js'
import { reportsAgainst } from './people.js'
import { mustAdmin, type Admin } from './session.js'

/* Every account, one person in full, and what the team can do about them. */
export const users = Router()

const DAY = 24 * 60 * 60_000
/** A session is renewed as it's used, a day at most behind: its end tells when it was last on. */
export const SESSION = 30 * DAY
/** The list is filtered on the page: past this many accounts it needs paging. */
const MOST = 5000

const PEOPLE = { role: 'USER' } satisfies Prisma.UserWhereInput

const seen = {
  wall: { select: { extensions: true, friendsOnly: true, closed: true, _count: { select: { notes: { where: { deletedAt: null } } } } } },
  sessions: { select: { expiresAt: true }, orderBy: { expiresAt: 'desc' }, take: 1 },
  purchases: { where: { status: 'PAID', amountCentavos: { gt: 0 } }, select: { kind: true, amountCentavos: true } },
  _count: {
    select: {
      reports: true,
      notesPinned: { where: { deletedAt: null } },
      friendsAsked: { where: { status: 'ACCEPTED' } },
      friendsAskedBy: { where: { status: 'ACCEPTED' } },
    },
  },
} satisfies Prisma.UserInclude

const userView = (u: Prisma.UserGetPayload<{ include: typeof seen }>, against: Map<string, number>) => ({
  username: u.username,
  name: u.name,
  email: u.email,
  photo: photoPath(u.photoKey),
  joinedAt: u.createdAt.getTime(),
  // Null when they're logged out everywhere: nothing says when they were last on.
  seenAt: u.sessions[0] ? Math.max(u.createdAt.getTime(), u.sessions[0].expiresAt.getTime() - SESSION) : null,
  extensions: u.wall?.extensions ?? 0,
  revealsBought: u.purchases.filter((p) => p.kind === 'REVEAL').length,
  notesOnWall: u.wall?._count.notes ?? 0,
  notesPinned: u._count.notesPinned,
  friends: u._count.friendsAsked + u._count.friendsAskedBy,
  reportsAgainst: against.get(u.id) ?? 0,
  reportsMade: u._count.reports,
  status: u.status.toLowerCase(),
  until: u.suspendedUntil?.getTime() ?? null,
  verified: !!u.verifiedAt,
  private: u.wall?.friendsOnly ?? false,
  closed: u.wall?.closed ?? false,
  signup: u.googleId ? 'google' : 'email',
  /** In pesos. */
  spent: u.purchases.reduce((n, p) => n + p.amountCentavos, 0) / 100,
  deleted: !!u.deletedAt,
})

users.get('/', async (req, res) => {
  await mustAdmin(req, res)
  const [rows, total] = await Promise.all([db.user.findMany({ where: PEOPLE, include: seen, orderBy: { createdAt: 'desc' }, take: MOST }), db.user.count({ where: PEOPLE })])
  const against = await reportsAgainst(rows.map((u) => u.id))
  res.json({ ok: true, total, users: rows.map((u) => userView(u, against)) })
})

/** One person, with everything the team looks at before deciding. */
async function whole(id: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id }, include: seen })
  const onWall = { wall: { select: { owner: { select: { username: true } } } } } satisfies Prisma.NoteInclude
  const [against, payments, reports, pinned, messages, notes, history] = await Promise.all([
    reportsAgainst([id]),
    db.purchase.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.report.findMany({ where: { note: { authorId: id } }, include: { note: { include: onWall } }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.note.findMany({ where: { authorId: id }, include: { ...onWall, _count: { select: { reports: true } } }, orderBy: { createdAt: 'desc' }, take: 500 }),
    db.teamMessage.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 200 }),
    db.teamNote.findMany({ where: { userId: id }, orderBy: { createdAt: 'asc' } }),
    db.adminLog.findMany({ where: { userId: id }, ...seenLog, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 200 }),
  ])
  return {
    ok: true,
    user: userView(u, against),
    payments: payments.map((p) => ({ id: p.id, product: p.kind === 'REVEAL' ? 'reveal' : 'extension', amount: p.amountCentavos / 100, provider: p.method ?? p.provider, ref: p.paymentRef ?? (p.amountCentavos ? p.providerRef : null), at: p.createdAt.getTime(), status: p.status.toLowerCase() })),
    reports: reports.map((r) => ({ id: r.id, message: r.note.message, wall: r.note.wall.owner.username, anonymous: r.note.anonymous, reason: r.reason, status: r.status.toLowerCase(), at: r.createdAt.getTime() })),
    pinned: pinned.map((n) => ({ id: n.id, message: n.message, wall: n.wall.owner.username, anonymous: n.anonymous, hidden: !!n.deletedAt, reports: n._count.reports, at: n.createdAt.getTime() })),
    messages: messages.map((m) => ({ id: m.id, text: m.text, at: m.createdAt.getTime() })),
    teamNotes: notes.map((n) => ({ id: n.id, text: n.text, at: n.createdAt.getTime() })),
    history: history.map(logView),
  }
}

async function find(username: string) {
  const u = await db.user.findFirst({ where: { ...PEOPLE, username: username.toLowerCase() }, select: { id: true } })
  if (!u) throw new HttpError(404, 'person', 'There is no one by that name.')
  return u.id
}

users.get('/:username', async (req, res) => {
  await mustAdmin(req, res)
  res.json(await whole(await find(req.params.username)))
})

type Held = { tx: Prisma.TransactionClient; u: Prisma.UserGetPayload<object>; admin: Admin; why: string; body: Record<string, unknown> }
/** What was done: for the log, and what the person is told, if anything. */
type Done = { action: string; detail?: string; tell?: string; photo?: string | null }

const words = (v: unknown, max: number, what: string) => {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!s || s.length > max) throw bad('text', `Write ${what}, in ${max} characters or fewer.`)
  return s
}
const change = ({ tx, u }: Held, data: Prisma.UserUpdateInput) => tx.user.update({ where: { id: u.id }, data })
const now = () => new Date()

const ACTIONS: Record<string, (h: Held) => Promise<Done>> = {
  async warn(h) {
    if (h.u.status === 'BANNED' || (h.u.status === 'SUSPENDED' && (!h.u.suspendedUntil || h.u.suspendedUntil > now()))) throw new HttpError(409, 'standing', 'They are suspended or banned: a warning would lighten that. Send a message instead.')
    await change(h, { status: 'WARNED', suspendedUntil: null })
    return { action: 'Warned', detail: h.why, tell: `A warning from the Pinnly team: ${h.why}. Please keep Pinnly kind.` }
  },
  async suspend(h) {
    const days = h.body.days
    if (days !== 1 && days !== 7 && days !== 30) throw bad('days', 'Choose how long.')
    if (h.u.status === 'BANNED') throw new HttpError(409, 'standing', 'They are banned. Restore them first.')
    await change(h, { status: 'SUSPENDED', suspendedUntil: new Date(Date.now() + days * DAY) })
    const span = `${days} day${days === 1 ? '' : 's'}`
    return { action: 'Suspended', detail: `${span}: ${h.why}`, tell: `Your account can't pin notes or add friends for ${span}: ${h.why}.` }
  },
  async ban(h) {
    await change(h, { status: 'BANNED', suspendedUntil: null })
    await h.tx.session.deleteMany({ where: { userId: h.u.id } })
    return { action: 'Banned', detail: h.why, tell: `Your account was closed: ${h.why}.` }
  },
  async restore(h) {
    await change(h, { status: 'ACTIVE', suspendedUntil: null })
    return { action: 'Restored to active', detail: h.why, tell: 'Your account is back to normal. Thanks for your patience!' }
  },
  async verify(h) {
    await change(h, { verifiedAt: now() })
    return { action: 'Verified', detail: 'Gave the verified tick' }
  },
  async unverify(h) {
    await change(h, { verifiedAt: null })
    return { action: 'Removed verified tick', detail: h.why }
  },
  async reset() {
    return { action: 'Sent password reset', detail: 'Emailed how to set a new one', tell: 'Please set a new password for your Pinnly account: open Log in, choose "Forgot password?", and enter this email. Your current password works until then.' }
  },
  async photo(h) {
    if (!h.u.photoKey) throw new HttpError(409, 'photo', 'They have no photo.')
    await change(h, { photoKey: null })
    return { action: 'Removed profile photo', detail: h.why, tell: `We removed your profile photo: ${h.why}.`, photo: h.u.photoKey }
  },
  async message(h) {
    const t = words(h.body.text, 500, 'a message')
    return { action: 'Sent message', detail: t, tell: t }
  },
  async note(h) {
    const t = words(h.body.text, 240, 'a note')
    await h.tx.teamNote.create({ data: { userId: h.u.id, text: t } })
    return { action: 'Added team note', detail: t }
  },
  async unnote(h) {
    const n = await h.tx.teamNote.findFirst({ where: { id: String(h.body.note), userId: h.u.id } })
    if (!n) throw new HttpError(404, 'note', 'That note is gone.')
    await h.tx.teamNote.delete({ where: { id: n.id } })
    return { action: 'Removed team note', detail: n.text }
  },
  /** For good. The row, their notes and their payments stay, without who they were (see User.deletedAt). */
  async delete(h) {
    const { u, tx } = h
    if (String(h.body.confirm).toLowerCase() !== u.username) throw bad('confirm', 'Type their username to confirm.')
    const gone = `deleted.${u.id.slice(-12)}`
    await tx.emailCode.deleteMany({ where: { email: u.email } })
    await tx.session.deleteMany({ where: { userId: u.id } })
    await tx.friendship.deleteMany({ where: { OR: [{ requesterId: u.id }, { addresseeId: u.id }] } })
    await tx.teamMessage.deleteMany({ where: { userId: u.id } })
    await tx.teamNote.deleteMany({ where: { userId: u.id } })
    await tx.wall.updateMany({ where: { ownerId: u.id }, data: { bio: '', closed: true, friendsOnly: true } })
    await change(h, { name: 'Deleted account', username: gone, email: `${gone}@deleted.invalid`, emailVerifiedAt: null, passwordHash: null, googleId: null, photoKey: null, verifiedAt: null, deletedAt: now() })
    return { action: 'Deleted account', detail: h.why, photo: u.photoKey }
  },
}
/** These say why: it's logged, and often what the person is told. */
const NEEDS_WHY = new Set(['warn', 'suspend', 'ban', 'restore', 'unverify', 'photo', 'delete'])

users.post('/:username/:action', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const act = req.params.action
  if (!Object.hasOwn(ACTIONS, act)) throw new HttpError(404, 'action', "There's no such action.")
  const id = await find(req.params.username)
  const why = NEEDS_WHY.has(act) ? words(text(req, 'why'), 300, 'why') : ''
  const { done, to } = await transact(async (tx) => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`
    const u = await tx.user.findUniqueOrThrow({ where: { id } })
    if (u.deletedAt && act !== 'note' && act !== 'unnote') throw new HttpError(409, 'deleted', 'This account was deleted.')
    const done = await ACTIONS[act]({ tx, u, admin, why, body: (req.body ?? {}) as Record<string, unknown> })
    if (done.tell) await tx.teamMessage.create({ data: { userId: id, text: done.tell } })
    await log(tx, admin, { area: 'users', action: done.action, target: `@${u.username}`, detail: done.detail, userId: id })
    return { done, to: u.email }
  })
  if (done.tell) tellThem(to, done.tell)
  if (done.photo) await dropPhoto(done.photo).catch((err) => console.error('photo not removed:', err))
  res.json(await whole(id))
})
