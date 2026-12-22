import { Router } from 'express'
import { mustActive, mustUser, userOf } from '../auth/session.js'
import { db, transact } from '../db.js'
import { areFriends, HERE } from '../friends/pair.js'
import type { ReportReason, User } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { limit } from '../limit.js'
import { photoPath } from './photos.js'
import { heightFrom, NOTE_WIDTH, problem, px } from './space.js'
import { inOrder } from './topics.js'
import { COLORS, lockWall, notesOf, noteView } from './view.js'

/* Someone else's wall: seeing it, and pinning a note on it. */
export const visits = Router()

const MINUTE = 60_000
const REASONS = new Map<string, ReportReason>([['hurtful', 'HURTFUL'], ['private', 'PRIVATE_INFO'], ['spam', 'SPAM'], ['other', 'OTHER']])

async function wallOf(username: string) {
  const wall = await db.wall.findFirst({
    where: { owner: { ...HERE, username: username.toLowerCase() } },
    include: { owner: true, topics: true },
  })
  if (!wall) throw new HttpError(404, 'wall', 'There is no wall by that name.')
  return wall
}
type Found = Awaited<ReturnType<typeof wallOf>>

/** A friends-only wall shows only to its owner and their friends. */
async function maySee(wall: Found, viewer: User | null) {
  if (!wall.friendsOnly || viewer?.id === wall.ownerId) return true
  if (!viewer) return false
  return areFriends(viewer.id, wall.ownerId)
}

async function shown(wall: Found, viewer: User | null) {
  const open = await maySee(wall, viewer)
  const plus = wall.extensions > 0
  return {
    ok: true,
    // For anyone else, a friends-only wall is a name and nothing more.
    wall: {
      name: wall.owner.name,
      username: wall.owner.username,
      photo: open ? photoPath(wall.owner.photoKey) : null,
      bio: open ? wall.bio : '',
      plan: plus ? 'plus' : 'free',
      private: wall.friendsOnly,
      closed: wall.closed,
      locked: !open,
      topics: open && plus ? inOrder(wall.topics) : [],
      photoAt: { x: wall.photoX, y: wall.photoY },
      madeAt: wall.createdAt.toISOString(),
    },
    notes: open ? (await notesOf(db, wall.id)).map((n) => noteView(n, { id: viewer?.id ?? null, ownerId: wall.ownerId, plus })) : [],
  }
}

/** Find walls: a username that starts with it, or a name with it in. Only for people with a wall. */
visits.get('/', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`find:${user.id}`, 120, MINUTE)
  const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().replace(/^@/, '').slice(0, 60)
  // % and _ mean "anything" to the database; here they're just characters.
  const like = q.replace(/[\\%_]/g, '\\$&')
  const found =
    q.length < 2
      ? []
      : await db.wall.findMany({
          where: { owner: { ...HERE, id: { not: user.id }, OR: [{ username: { startsWith: like } }, { name: { contains: like } }] } },
          include: { owner: { select: { name: true, username: true, photoKey: true } } },
          orderBy: { owner: { username: 'asc' } },
          take: 20,
        })
  // The very username typed comes first.
  found.sort((a, b) => Number(b.owner.username === q.toLowerCase()) - Number(a.owner.username === q.toLowerCase()))
  res.set('cache-control', 'no-store').json({
    ok: true,
    walls: found.map((w) => ({
      name: w.owner.name,
      username: w.owner.username,
      photo: w.friendsOnly ? null : photoPath(w.owner.photoKey),
      private: w.friendsOnly,
      closed: w.closed,
    })),
  })
})

visits.get('/:username', async (req, res) => {
  limit(`visit:${req.ip}`, 240, MINUTE)
  const viewer = await userOf(req, res)
  res.set('cache-control', 'no-store').json(await shown(await wallOf(req.params.username), viewer))
})

visits.post('/:username/notes', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`pin:${user.id}`, 30, 10 * MINUTE)
  mustActive(user, 'pin notes')
  const wall = await wallOf(req.params.username)
  if (wall.ownerId === user.id) throw bad('own', 'This is your own wall.')
  if (!(await maySee(wall, user))) throw new HttpError(403, 'friends', "Only this wall's friends can pin on it.")

  const body = (req.body ?? {}) as Record<string, unknown>
  const message = text(req, 'message').replace(/\s+/g, ' ')
  if (message.length < 2 || message.length > 200) throw bad('message', 'Write 2 to 200 characters.')
  const color = COLORS[text(req, 'color')]
  if (!color) throw bad('color', 'Pick a paper.')
  const sign = text(req, 'sign')
  if (!['account', 'name', 'anonymous'].includes(sign)) throw bad('sign', 'Choose how to sign it.')
  const signedAs = sign === 'name' ? text(req, 'name').replace(/\s+/g, ' ') : null
  if (signedAs !== null && (!signedAs || signedAs.length > 30)) throw bad('name', 'Sign with 1 to 30 characters.')
  const hint = sign === 'anonymous' ? text(req, 'hint').replace(/\s+/g, ' ') : ''
  if (hint.length > 60) throw bad('hint', 'Keep the hint to 60 characters.')
  const topic = text(req, 'topic')
  const topicId = topic ? wall.topics.find((t) => t.name === topic)?.id : null
  if (topicId === undefined) throw bad('topic', "This wall doesn't have that topic.")
  const tilt = typeof body.tilt === 'number' && Math.abs(body.tilt) <= 3 ? Math.round(body.tilt * 10) / 10 : 0
  const box = { x: px(body.x), y: px(body.y), width: NOTE_WIDTH, height: heightFrom(body.height, message), tilt }

  const id = await transact(async (tx) => {
    await lockWall(tx, wall.id)
    // As it is now: it may have been closed, or the spot taken, since the page was loaded.
    const now = await tx.wall.findUniqueOrThrow({ where: { id: wall.id } })
    if (now.closed) throw new HttpError(403, 'closed', 'This wall is closed to new notes.')
    if (now.friendsOnly && !wall.friendsOnly) throw new HttpError(403, 'friends', "Only this wall's friends can pin on it.")
    const others = await tx.note.findMany({ where: { wallId: wall.id, deletedAt: null }, select: { id: true, x: true, y: true, width: true, height: true, tilt: true } })
    const wrong = problem([...others, { id: 'new', ...box }], new Set(['new']), { x: now.photoX, y: now.photoY }, now.bio)
    if (wrong) throw new HttpError(409, wrong, wrong === 'overlap' ? 'Someone just pinned there. Pick another spot.' : "That's outside the wall.")
    const note = await tx.note.create({
      data: { wallId: wall.id, authorId: user.id, message, color, anonymous: sign === 'anonymous', signedAs, hint: hint || null, topicId, ...box },
    })
    return note.id
  })
  res.status(201).json({ ...(await shown(await wallOf(req.params.username), user)), id })
})

/**
 * Report a note to the team: by anyone who can see it, the wall's owner too.
 * Only the team hears of it. One report per person per note: sent again while
 * it's waiting, it takes the place of the first.
 */
visits.post('/:username/notes/:id/report', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`report:${user.id}`, 30, 60 * MINUTE)
  const wall = await wallOf(req.params.username)
  if (!(await maySee(wall, user))) throw new HttpError(403, 'friends', "Only this wall's friends can see its notes.")
  const reason = REASONS.get(text(req, 'reason'))
  if (!reason) throw bad('reason', "Choose what's wrong with it.")
  const details = text(req, 'details')
  if (details.length > 500) throw bad('details', 'Keep it to 500 characters.')
  if (reason === 'OTHER' && !details) throw bad('details', "Tell us what's wrong with it.")

  await transact(async (tx) => {
    // One at a time on a note: sent twice at once, it's still one report.
    await tx.$queryRaw`SELECT id FROM Note WHERE id = ${req.params.id} FOR UPDATE`
    const note = await tx.note.findFirst({ where: { id: req.params.id, wallId: wall.id, deletedAt: null }, select: { id: true, authorId: true } })
    if (!note) throw new HttpError(404, 'note', 'That note is gone.')
    if (note.authorId === user.id) throw bad('own', 'You pinned this note yourself.')
    const before = await tx.report.findUnique({ where: { noteId_reporterId: { noteId: note.id, reporterId: user.id } } })
    const said = { reason, details: details || null }
    if (!before) await tx.report.create({ data: { noteId: note.id, reporterId: user.id, ...said } })
    else if (before.status === 'OPEN') await tx.report.update({ where: { id: before.id }, data: said })
    else throw new HttpError(409, 'reported', 'You reported this note before, and the team has it already.')
  })
  res.status(201).json({ ok: true })
})
