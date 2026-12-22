import { Router } from 'express'
import { db, transact } from '../db.js'
import type { Prisma, ReportStatus, User, UserStatus } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { nearestSpot } from '../walls/space.js'
import { lockWall } from '../walls/view.js'
import { log, logView, seenLog, short, tellThem } from './log.js'
import { personView, reportsAgainst, seenPerson } from './people.js'
import { mustAdmin, type Admin } from './session.js'

/*
 * The queue of reported notes, and what the team decides. A removed note is
 * taken down for every report on it at once. Each decision keeps how things
 * were, so it can be undone.
 */
export const reports = Router()

const DAY = 24 * 60 * 60_000
const WAITING: ReportStatus[] = ['OPEN', 'ESCALATED']

type Tx = Prisma.TransactionClient
/** Read committed: after waiting for a lock, it must see what the one before it did. */
const change = <T>(run: (tx: Tx) => Promise<T>) => transact(run, 'ReadCommitted')
type Standing = { status: UserStatus; until: number | null }
type Undo = { from: { id: string; status: ReportStatus }[]; to: ReportStatus; note: string | null; user: { id: string; from: Standing; to: Standing } | null }

const KINDS = {
  remove: { to: 'REMOVED', user: null, action: 'Removed note' },
  warn: { to: 'REMOVED', user: 'WARNED', action: 'Removed note, warned sender' },
  suspend: { to: 'REMOVED', user: 'SUSPENDED', action: 'Removed note, suspended sender 7 days' },
  ban: { to: 'REMOVED', user: 'BANNED', action: 'Removed note, banned sender' },
  dismiss: { to: 'DISMISSED', user: null, action: 'Dismissed report' },
  escalate: { to: 'ESCALATED', user: null, action: 'Escalated report' },
} as const satisfies Record<string, { to: ReportStatus; user: UserStatus | null; action: string }>
type Kind = keyof typeof KINDS

const TOLD: Record<'WARNED' | 'SUSPENDED' | 'BANNED', (why: string) => string> = {
  WARNED: (why) => `A note you pinned was removed (${why}). Please keep Pinnly kind: next time it may lead to a suspension.`,
  SUSPENDED: (why) => `A note you pinned was removed (${why}). Your account can't pin notes or add friends for 7 days.`,
  BANNED: (why) => `A note you pinned was removed (${why}), and your account was closed.`,
}

const seen = {
  note: { include: { author: seenPerson, wall: { select: { owner: seenPerson } }, _count: { select: { reports: true } } } },
  reporter: seenPerson,
} satisfies Prisma.ReportInclude

async function queue() {
  const [waiting, closed, groups] = await Promise.all([
    db.report.findMany({ where: { status: { in: WAITING } }, include: seen, orderBy: { createdAt: 'asc' }, take: 500 }),
    db.report.findMany({ where: { status: { notIn: WAITING } }, include: seen, orderBy: { resolvedAt: 'desc' }, take: 300 }),
    db.report.groupBy({ by: ['status'], _count: true }),
  ])
  const rows = [...waiting, ...closed]
  const [against, logs] = await Promise.all([
    reportsAgainst(rows.map((r) => r.note.authorId)),
    db.adminLog.findMany({ where: { reportId: { in: rows.map((r) => r.id) } }, ...seenLog, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
  ])
  const last = new Map<string, (typeof logs)[number]>()
  for (const e of logs) if (!last.has(e.reportId!)) last.set(e.reportId!, e)
  const count = (s: ReportStatus) => groups.find((g) => g.status === s)?._count ?? 0
  return {
    ok: true,
    counts: { open: count('OPEN'), escalated: count('ESCALATED'), removed: count('REMOVED'), dismissed: count('DISMISSED') },
    reports: rows.map((r) => ({
      id: r.id,
      noteId: r.noteId,
      message: r.note.message,
      anonymous: r.note.anonymous,
      signedAs: r.note.signedAs,
      // Off the wall, whoever took it down.
      gone: !!r.note.deletedAt,
      reason: r.reason,
      details: r.details,
      status: r.status.toLowerCase(),
      at: r.createdAt.getTime(),
      alsoReported: r.note._count.reports - 1,
      sender: personView(r.note.author),
      // On their other notes.
      past: (against.get(r.note.authorId) ?? 0) - r.note._count.reports,
      wall: personView(r.note.wall.owner),
      reporter: r.reporter ? personView(r.reporter) : null,
      log: last.has(r.id) ? logView(last.get(r.id)!) : null,
    })),
  }
}

/** A report with its note, once nothing else can change them: the wall and the sender are locked. */
async function hold(tx: Tx, id: string) {
  const at = await tx.report.findUnique({ where: { id }, select: { note: { select: { wallId: true, authorId: true } } } })
  if (!at) throw new HttpError(404, 'report', 'That report is gone.')
  await lockWall(tx, at.note.wallId)
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${at.note.authorId} FOR UPDATE`
  await tx.$queryRaw`SELECT id FROM Report WHERE id = ${id} FOR UPDATE`
  return tx.report.findUniqueOrThrow({ where: { id }, include: { note: { include: { author: true, wall: true } } } })
}
type Held = Awaited<ReturnType<typeof hold>>

const targetOf = (r: Held) => `note ${short(r.noteId)} · report ${short(r.id)}`
const standing = (u: User): Standing => ({ status: u.status, until: u.suspendedUntil?.getTime() ?? null })
const same = (a: Standing, b: Standing) => a.status === b.status && a.until === b.until

async function setStanding(tx: Tx, userId: string, to: Standing) {
  await tx.user.update({ where: { id: userId }, data: { status: to.status, suspendedUntil: to.until === null ? null : new Date(to.until) } })
  if (to.status === 'BANNED') await tx.session.deleteMany({ where: { userId } })
}

/** The sender's standing after this. It never gets lighter than it is. */
function next(u: User, to: UserStatus): Standing {
  const now = standing(u)
  const suspended = now.status === 'SUSPENDED' && (now.until === null || now.until > Date.now())
  if (now.status === 'BANNED') return now
  if (to === 'BANNED') return { status: to, until: null }
  if (to === 'SUSPENDED') return suspended && now.until === null ? now : { status: to, until: Math.max(now.until ?? 0, Date.now() + 7 * DAY) }
  return suspended ? now : { status: 'WARNED', until: null }
}

/** Put a note the team took down back up: where it was, or as near as there's room. */
async function putBack(tx: Tx, { note }: Held) {
  if (!note.removedByTeam) return false
  const others = await tx.note.findMany({ where: { wallId: note.wallId, deletedAt: null }, select: { id: true, x: true, y: true, width: true, height: true, tilt: true } })
  const at = nearestSpot(others, note, { x: note.wall.photoX, y: note.wall.photoY }, note.wall.bio)
  if (!at) throw new HttpError(409, 'full', "There's no room left on that wall to put the note back.")
  await tx.note.update({ where: { id: note.id }, data: { ...at, deletedAt: null, deletedById: null, removedByTeam: false } })
  return true
}

/** One decision on one report. Null if it was decided meanwhile. */
async function decide(admin: Admin, id: string, kind: Kind, why: string) {
  const k = KINDS[kind]
  const done = await change(async (tx) => {
    const r = await hold(tx, id)
    if (!WAITING.includes(r.status) || (kind === 'escalate' && r.status !== 'OPEN')) return null
    const { author } = r.note
    if (k.user && author.deletedAt) throw new HttpError(409, 'deleted', 'That account was deleted. You can still remove the note.')

    const list = k.to === 'REMOVED' ? await tx.report.findMany({ where: { noteId: r.noteId, status: { in: WAITING } }, select: { id: true, status: true } }) : [{ id, status: r.status }]
    const closed = k.to === 'ESCALATED' ? {} : { resolvedAt: new Date(), resolvedById: admin.id }
    await tx.report.updateMany({ where: { id: { in: list.map((x) => x.id) } }, data: { status: k.to, action: why, ...closed } })
    let note: string | null = null
    if (k.to === 'REMOVED') {
      const down = await tx.note.updateMany({ where: { id: r.noteId, deletedAt: null }, data: { deletedAt: new Date(), deletedById: admin.id, removedByTeam: true } })
      if (down.count) note = r.noteId
    }

    let user: Undo['user'] = null
    let told: string | null = null
    let detail = why
    if (k.user) {
      const from = standing(author)
      const to = next(author, k.user)
      if (!same(from, to)) await setStanding(tx, author.id, to)
      user = { id: author.id, from, to }
      told = TOLD[k.user](why)
      await tx.teamMessage.create({ data: { userId: author.id, text: told } })
      const did = to.status === k.user ? k.user.toLowerCase() : `told (stays ${to.status.toLowerCase()})`
      detail = `${why} · @${author.username} ${did}`
    }
    const undo: Undo = { from: list, to: k.to, note, user }
    const entry = await log(tx, admin, { area: 'reports', action: k.action, target: targetOf(r), detail, userId: author.id, reportId: id, undo })
    // The other reports on the note close with it, each with its own line.
    for (const o of list) if (o.id !== id) await log(tx, admin, { area: 'reports', action: k.action, target: `note ${short(r.noteId)} · report ${short(o.id)}`, detail: `${why} · closed with report ${short(id)}`, reportId: o.id })
    return { log: entry.id, told, email: author.email }
  })
  if (done?.told) tellThem(done.email, done.told)
  return done?.log ?? null
}

const whyFrom = (v: string) => {
  if (!v || v.length > 300) throw bad('why', 'Write why, in 300 characters or fewer.')
  return v
}
const idsFrom = (v: unknown, max: number) => {
  if (!Array.isArray(v) || !v.length || v.length > max || v.some((x) => typeof x !== 'string')) throw bad('ids', 'Choose what to change.')
  return [...new Set(v as string[])]
}

reports.get('/', async (req, res) => {
  await mustAdmin(req, res)
  res.json(await queue())
})

reports.post('/decide', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const kind = text(req, 'kind') as Kind
  if (!Object.hasOwn(KINDS, kind)) throw bad('kind', 'Choose what to do.')
  const why = whyFrom(text(req, 'why'))
  const ids = idsFrom(req.body.ids, 500)
  // Many at once is for removing and dismissing; what happens to a person is decided one by one.
  if (ids.length > 1 && kind !== 'remove' && kind !== 'dismiss') throw bad('ids', 'Decide this one report at a time.')
  const logs: string[] = []
  for (const id of ids) {
    const done = await decide(admin, id, kind, why)
    if (done) logs.push(done)
  }
  if (!logs.length) throw new HttpError(409, 'decided', 'That was decided already.')
  res.json({ ...(await queue()), logs })
})

/** Back in the queue; a note the team removed goes back up, for every report on it. */
reports.post('/:id/reopen', async (req, res) => {
  const admin = await mustAdmin(req, res)
  await change(async (tx) => {
    const r = await hold(tx, req.params.id)
    if (r.status === 'OPEN') return
    const removed = r.status === 'REMOVED'
    const back = removed && (await putBack(tx, r))
    await tx.report.updateMany({ where: removed ? { noteId: r.noteId, status: 'REMOVED' } : { id: r.id }, data: { status: 'OPEN', resolvedAt: null, resolvedById: null, action: null } })
    await log(tx, admin, { area: 'reports', action: 'Reopened report', target: targetOf(r), detail: back ? 'Back in the queue, note back on the wall' : `Back in the queue (was ${r.status.toLowerCase()})`, reportId: r.id, userId: r.note.authorId })
  })
  res.json(await queue())
})

/** Put decisions back exactly as they were. The person's standing too, unless it has changed again since. */
reports.post('/undo', async (req, res) => {
  const admin = await mustAdmin(req, res)
  for (const id of idsFrom(req.body.logs, 500).reverse()) {
    const mail = await change(async (tx) => {
      const claimed = await tx.adminLog.updateMany({ where: { id, adminId: admin.id, undoneAt: null, area: 'reports', reportId: { not: null } }, data: { undoneAt: new Date() } })
      const entry = claimed.count ? await tx.adminLog.findUniqueOrThrow({ where: { id } }) : null
      const undo = entry?.undo as Undo | null | undefined
      if (!entry || !undo) throw new HttpError(409, 'undone', "That can't be undone any more.")
      const r = await hold(tx, entry.reportId!)
      if (r.status !== undo.to) throw new HttpError(409, 'changed', 'That report has changed since. Reopen it instead.')
      if (undo.note) await putBack(tx, r)
      for (const x of undo.from) await tx.report.updateMany({ where: { id: x.id, status: undo.to }, data: { status: x.status, resolvedAt: null, resolvedById: null, action: null } })
      const { author } = r.note
      const u = undo.user
      const lift = !!u && !author.deletedAt && !same(u.from, u.to) && same(standing(author), u.to)
      if (lift) await setStanding(tx, author.id, u.from)
      let told: string | null = null
      if (u) {
        told = lift && u.to.status !== 'WARNED' ? 'We made a mistake: your account is back as it was. Sorry about that.' : 'We made a mistake: please ignore our last message. Sorry about that.'
        if (author.deletedAt) told = null
        else await tx.teamMessage.create({ data: { userId: author.id, text: told } })
      }
      await log(tx, admin, { area: 'reports', action: 'Undid', target: entry.target, detail: entry.action, reportId: r.id, userId: author.id })
      return told ? { to: author.email, told } : null
    })
    if (mail) tellThem(mail.to, mail.told)
  }
  res.json(await queue())
})
