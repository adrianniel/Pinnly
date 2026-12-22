import { Router } from 'express'
import { db } from '../db.js'
import { Prisma } from '../generated/prisma/client.js'
import { getSite } from '../site/settings.js'
import { HELD } from './content.js'
import { feedbackView } from './feedback.js'
import { logView, seenLog } from './log.js'
import { personView, seenPerson } from './people.js'
import { mustAdmin } from './session.js'
import { SESSION } from './users.js'

const DAY = 24 * 60 * 60_000
const PEOPLE = { role: 'USER', deletedAt: null } satisfies Prisma.UserWhereInput
const product = (kind: string) => (kind === 'REVEAL' ? 'reveal' : 'extension')

/* ------------------------------------------------------------ Overview */

export const overview = Router()
/** To-dos of each kind sent to the page; the counts say how many there are in all. */
const TODOS = 20

overview.get('/', async (req, res) => {
  await mustAdmin(req, res)
  const now = Date.now()
  const ago = (days: number) => new Date(now - days * DAY)
  const withNote = { note: { select: { message: true, wall: { select: { owner: { select: { username: true } } } }, _count: { select: { reports: true } } } } } satisfies Prisma.ReportInclude
  const waiting = (status: 'OPEN' | 'ESCALATED') => db.report.findMany({ where: { status }, include: withNote, orderBy: { createdAt: 'asc' }, take: TODOS })
  const [site, users, week, before, on, open, openCount, escalated, escalatedCount, feedback, feedbackNew, problems, held, watch, signups, sales, paying, recent] = await Promise.all([
    getSite(),
    db.user.count({ where: PEOPLE }),
    db.user.count({ where: { ...PEOPLE, createdAt: { gte: ago(7) } } }),
    db.user.count({ where: { ...PEOPLE, createdAt: { gte: ago(14), lt: ago(7) } } }),
    // Renewed as it's used, once a day at most: these were on in about the last day.
    db.user.count({ where: { ...PEOPLE, sessions: { some: { expiresAt: { gt: new Date(now + SESSION - DAY) } } } } }),
    waiting('OPEN'),
    db.report.count({ where: { status: 'OPEN' } }),
    waiting('ESCALATED'),
    db.report.count({ where: { status: 'ESCALATED' } }),
    db.feedback.findMany({ where: { status: 'NEW' }, include: { user: seenPerson }, orderBy: { createdAt: 'asc' }, take: TODOS }),
    db.feedback.count({ where: { status: 'NEW' } }),
    db.feedback.count({ where: { status: 'NEW', kind: 'PROBLEM' } }),
    db.note.count({ where: HELD }),
    db.$queryRaw<{ username: string; name: string; reports: bigint }[]>`
      SELECT u.username, u.name, COUNT(*) AS reports FROM Report r JOIN Note n ON n.id = r.noteId JOIN User u ON u.id = n.authorId
      WHERE u.status = 'ACTIVE' AND u.deletedAt IS NULL GROUP BY u.id, u.username, u.name HAVING COUNT(*) >= 3 ORDER BY reports DESC LIMIT ${TODOS}`,
    db.user.findMany({ where: { role: 'USER', createdAt: { gte: ago(31) } }, select: { createdAt: true } }),
    // Enough for this month and the same days of the last.
    db.purchase.findMany({ where: { status: 'PAID', paidAt: { gte: ago(63) } }, select: { paidAt: true, amountCentavos: true, kind: true } }),
    db.purchase.groupBy({ by: ['userId'], where: { status: 'PAID', userId: { not: null } } }),
    db.adminLog.findMany({ ...seenLog, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 6 }),
  ])
  const reportView = (r: (typeof open)[number]) => ({ id: r.id, reason: r.reason, at: r.createdAt.getTime(), message: r.note.message, wall: r.note.wall.owner.username, alsoReported: r.note._count.reports - 1 })
  res.json({
    ok: true,
    maintenance: site.maintenance,
    signupsOpen: site.signups,
    users: { total: users, week, before, on, paying: paying.length },
    counts: { open: openCount, escalated: escalatedCount, feedback: feedbackNew, problems, held },
    open: open.map(reportView),
    escalated: escalated.map(reportView),
    feedback: feedback.map(feedbackView),
    watch: watch.map((u) => ({ ...u, reports: Number(u.reports) })),
    signups: signups.map((u) => u.createdAt.getTime()),
    sales: sales.map((p) => ({ at: p.paidAt!.getTime(), amount: p.amountCentavos / 100, product: product(p.kind) })),
    recent: recent.map(logView),
  })
})

/* ------------------------------------------------------------ Income */

export const income = Router()
/** The page adds these up itself: past this many it needs sums from the database. */
const MOST = 10_000

income.get('/', async (req, res) => {
  await mustAdmin(req, res)
  const [rows, total, people] = await Promise.all([
    db.purchase.findMany({ include: { user: seenPerson }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MOST }),
    db.purchase.count(),
    db.user.count({ where: PEOPLE }),
  ])
  res.json({
    ok: true,
    total,
    people,
    payments: rows.map((p) => ({
      id: p.id,
      product: product(p.kind),
      amount: p.amountCentavos / 100,
      status: p.status.toLowerCase(),
      provider: p.provider,
      ref: p.providerRef,
      at: (p.paidAt ?? p.createdAt).getTime(),
      // Null once the account's row is gone.
      from: p.user ? personView(p.user) : null,
    })),
  })
})
