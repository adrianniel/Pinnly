import { Router } from 'express'
import { db, transact } from '../db.js'
import { Prisma, type Note } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { getSite } from '../site/settings.js'
import { teamClosing } from '../walls/closed.js'
import { sidesOf } from '../pay/deliver.js'
import { nearestSpot } from '../walls/space.js'
import { lockWall } from '../walls/view.js'
import { log, short } from './log.js'
import { personView, seenPerson } from './people.js'
import { mustAdmin } from './session.js'
import { SESSION } from './users.js'

/*
 * Every note and every wall. The team can hide a note and bring it back, let
 * one through that was held for a blocked word, and close a wall to new notes
 * for a while. Deleting a note for good is up to the wall's owner.
 */
export const content = Router()

const HOUR = 60 * 60_000
/** The list grows by "Show more" up to this; past it, searching finds the rest. */
const MOST_NOTES = 1000
/** The walls are filtered on the page, as the users are. */
const MOST_WALLS = 5000

const whyFrom = (v: string) => {
  if (!v || v.length > 300) throw bad('why', 'Write why, in 300 characters or fewer.')
  return v
}

/* ------------------------------------------------------------ Notes */

const HIDDEN = { deletedAt: { not: null }, removedByTeam: true } satisfies Prisma.NoteWhereInput
export const HELD = { deletedAt: { not: null }, removedByTeam: false, heldFor: { not: null }, approvedAt: null } satisfies Prisma.NoteWhereInput
const FILTERS: Record<string, Prisma.NoteWhereInput> = { all: {}, reported: { reports: { some: {} } }, held: HELD, hidden: HIDDEN, anonymous: { anonymous: true } }

/** Up, hidden by the team, held for a blocked word, or taken down by the wall's owner. */
const stateOf = (n: Pick<Note, 'deletedAt' | 'removedByTeam' | 'heldFor' | 'approvedAt'>) => (!n.deletedAt ? 'up' : n.removedByTeam ? 'hidden' : n.heldFor && !n.approvedAt ? 'held' : 'gone')

content.get('/notes', async (req, res) => {
  await mustAdmin(req, res)
  const ask = (k: string) => (typeof req.query[k] === 'string' ? req.query[k] : '').trim()
  const filter = ask('filter') || 'all'
  if (!Object.hasOwn(FILTERS, filter)) throw bad('filter', "There's no such filter.")
  const q = ask('q').replace(/^@/, '').slice(0, 60)
  const wall = ask('wall').replace(/^@/, '').toLowerCase()
  const take = Math.min(MOST_NOTES, Math.max(1, Number.parseInt(ask('take'), 10) || 50))
  const on: Prisma.NoteWhereInput = wall ? { wall: { owner: { username: wall } } } : {}
  // % and _ mean "anything" to the database; here they're just characters.
  const like = q.replace(/[\\%_]/g, '\\$&')
  const who = { OR: [{ username: { contains: like } }, { name: { contains: like } }] }
  const found: Prisma.NoteWhereInput = like ? { OR: [{ message: { contains: like } }, { id: { endsWith: like } }, { author: who }, { wall: { owner: who } }] } : {}
  const where = { AND: [on, FILTERS[filter], found] }
  const [rows, total, site, ...counts] = await Promise.all([
    db.note.findMany({
      where,
      include: { author: seenPerson, wall: { select: { owner: seenPerson } }, reports: { select: { id: true, status: true } } },
      orderBy: [...(filter === 'reported' ? [{ reports: { _count: 'desc' as const } }] : []), { createdAt: 'desc' }, { id: 'desc' }],
      take,
    }),
    db.note.count({ where }),
    getSite(),
    ...Object.values(FILTERS).map((f) => db.note.count({ where: { AND: [on, f] } })),
  ])
  res.json({
    ok: true,
    total,
    words: site.blockedWords,
    counts: Object.fromEntries(Object.keys(FILTERS).map((k, i) => [k, counts[i]])),
    notes: rows.map((n) => ({
      id: n.id,
      message: n.message,
      anonymous: n.anonymous,
      signedAs: n.signedAs,
      at: n.createdAt.getTime(),
      state: stateOf(n),
      heldFor: n.heldFor,
      approved: !!n.approvedAt,
      reports: n.reports.length,
      // Removed over a report: it comes back by reopening that.
      removedBy: n.reports.find((r) => r.status === 'REMOVED')?.id ?? null,
      sender: personView(n.author),
      wall: personView(n.wall.owner),
    })),
  })
})

/** Put a note that's down back up: where it was, or as near as there's room. Its wall must be locked. */
export async function putUp(tx: Prisma.TransactionClient, note: Prisma.NoteGetPayload<{ include: { wall: true } }>) {
  const others = await tx.note.findMany({ where: { wallId: note.wallId, deletedAt: null }, select: { id: true, x: true, y: true, width: true, height: true, tilt: true } })
  const at = nearestSpot(others, note, { x: note.wall.photoX, y: note.wall.photoY }, note.wall.bio, await sidesOf(tx, note.wallId))
  if (!at) throw new HttpError(409, 'full', "There's no room left on that wall to put the note back.")
  await tx.note.update({ where: { id: note.id }, data: { ...at, deletedAt: null, deletedById: null, removedByTeam: false, ...(note.heldFor ? { approvedAt: note.approvedAt ?? new Date() } : {}) } })
}

content.post('/notes/:id/:action', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const act = req.params.action
  if (act !== 'hide' && act !== 'unhide' && act !== 'approve') throw new HttpError(404, 'action', "There's no such action.")
  const why = act === 'hide' ? whyFrom(text(req, 'why')) : ''
  await transact(async (tx) => {
    const at = await tx.note.findUnique({ where: { id: req.params.id }, select: { wallId: true } })
    if (!at) throw new HttpError(404, 'note', 'That note is gone.')
    await lockWall(tx, at.wallId)
    const n = await tx.note.findUniqueOrThrow({ where: { id: req.params.id }, include: { wall: { include: { owner: { select: { username: true } } } }, reports: { where: { status: 'REMOVED' }, select: { id: true } } } })
    const state = stateOf(n)
    const wall = `@${n.wall.owner.username}'s wall`
    const changed = new HttpError(409, 'changed', 'That note has changed since. Here it is as it is now.')
    let action: string
    let detail: string
    if (act === 'hide') {
      if (state !== 'up' && state !== 'held') throw changed
      await tx.note.update({ where: { id: n.id }, data: { deletedAt: n.deletedAt ?? new Date(), deletedById: admin.id, removedByTeam: true } })
      action = 'Hid note'
      detail = `${why} (on ${wall})`
    } else {
      if (state !== (act === 'unhide' ? 'hidden' : 'held')) throw changed
      if (n.reports.length) throw new HttpError(409, 'report', 'That note was removed over a report. Reopen the report to bring it back.')
      await putUp(tx, n)
      action = act === 'unhide' ? 'Unhid note' : 'Approved held note'
      detail = act === 'unhide' ? `Back on ${wall}` : `Held for "${n.heldFor}", on ${wall}`
    }
    await log(tx, admin, { area: 'content', action, target: `note ${short(n.id)}`, detail, userId: n.authorId })
  }, 'ReadCommitted')
  res.json({ ok: true })
})

/* ------------------------------------------------------------ Walls */

content.get('/walls', async (req, res) => {
  await mustAdmin(req, res)
  const where = { owner: { role: 'USER', deletedAt: null } } satisfies Prisma.WallWhereInput
  const [rows, total, notes, reports] = await Promise.all([
    db.wall.findMany({
      where,
      include: { owner: { select: { ...seenPerson.select, sessions: { select: { expiresAt: true }, orderBy: { expiresAt: 'desc' }, take: 1 } } } },
      orderBy: { createdAt: 'desc' },
      take: MOST_WALLS,
    }),
    db.wall.count({ where }),
    db.note.groupBy({ by: ['wallId'], where: { deletedAt: null }, _count: true, _max: { createdAt: true } }),
    db.$queryRaw<{ id: string; n: bigint }[]>`SELECT n.wallId AS id, COUNT(*) AS n FROM Report r JOIN Note n ON n.id = r.noteId GROUP BY n.wallId`,
  ])
  const pinned = new Map(notes.map((n) => [n.wallId, n]))
  const reported = new Map(reports.map((r) => [r.id, Number(r.n)]))
  res.json({
    ok: true,
    total,
    walls: rows.map((w) => {
      const seen = w.owner.sessions[0]
      return {
        owner: personView(w.owner),
        extensions: w.extensions,
        private: w.friendsOnly,
        closed: w.closed,
        team: teamClosing(w),
        notes: pinned.get(w.id)?._count ?? 0,
        reports: reported.get(w.id) ?? 0,
        // The owner was on, or someone pinned a note.
        activeAt: Math.max(w.createdAt.getTime(), seen ? seen.expiresAt.getTime() - SESSION : 0, pinned.get(w.id)?._max.createdAt?.getTime() ?? 0),
      }
    }),
  })
})

const SPANS = new Map([[24, '24 hours'], [72, '3 days'], [168, '7 days'], [0, 'Until reopened']])

content.post('/walls/:username/:action', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const act = req.params.action
  if (act !== 'close' && act !== 'reopen') throw new HttpError(404, 'action', "There's no such action.")
  const hours = req.body?.hours as number
  if (act === 'close' && !SPANS.has(hours)) throw bad('hours', 'Choose how long.')
  const why = act === 'close' ? whyFrom(text(req, 'why')) : ''
  await transact(async (tx) => {
    const at = await tx.wall.findFirst({ where: { owner: { username: req.params.username.toLowerCase(), role: 'USER', deletedAt: null } }, select: { id: true } })
    if (!at) throw new HttpError(404, 'wall', 'There is no wall by that name.')
    await lockWall(tx, at.id)
    const w = await tx.wall.findUniqueOrThrow({ where: { id: at.id }, include: { owner: { select: { id: true, username: true } } } })
    if (!!teamClosing(w) === (act === 'close')) throw new HttpError(409, 'changed', act === 'close' ? 'That wall is closed already.' : 'That wall is open already.')
    await tx.wall.update({ where: { id: w.id }, data: act === 'close' ? { teamClosed: true, teamClosedUntil: hours ? new Date(Date.now() + hours * HOUR) : null } : { teamClosed: false, teamClosedUntil: null } })
    await log(tx, admin, {
      area: 'content',
      action: act === 'close' ? 'Closed wall for pinning' : 'Reopened wall',
      target: `@${w.owner.username}`,
      detail: act === 'close' ? `${SPANS.get(hours)} · ${why}` : 'Open for pinning again',
      userId: w.owner.id,
    })
  }, 'ReadCommitted')
  res.json({ ok: true })
})
