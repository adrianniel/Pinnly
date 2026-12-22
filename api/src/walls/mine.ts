import express, { Router, type Request, type Response } from 'express'
import { mustUser } from '../auth/session.js'
import { db, transact } from '../db.js'
import { Prisma, type User, type Wall } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { limit } from '../limit.js'
import { itsSides, sidesFrom, sidesOf } from '../pay/deliver.js'
import { claimedBy } from '../pay/routes.js'
import { teamClosing } from './closed.js'
import { dropPhoto, keepPhoto, MAX_PHOTO, photoPath } from './photos.js'
import { photoFits, problem, px } from './space.js'
import { DEFAULT_TOPICS, inOrder, MAX_TOPICS, startTopics } from './topics.js'
import { lockWall, notesOf, noteView, type Tx } from './view.js'

/* Your own wall: how it is, and changing it. */
export const mine = Router()

const MINUTE = 60_000
/** Free walls may take down this many notes; Wall+ any number. */
const FREE_DELETES = 5
const REACTIONS = ['❤️', '🥹', '😂', '👏', '🫶']

const isPlus = (wall: Wall) => wall.extensions > 0
const plusOnly = (wall: Wall) => {
  if (!isPlus(wall)) throw new HttpError(403, 'plus', 'That comes with Wall+.')
}

/** Who's asking, and their wall (made now if they never had one). */
async function mineOf(req: Request, res: Response): Promise<{ user: User; wall: Wall }> {
  const user = await mustUser(req, res)
  const wall =
    (await db.wall.findUnique({ where: { ownerId: user.id } })) ??
    (await db.wall.upsert({ where: { ownerId: user.id }, update: {}, create: { ownerId: user.id, topics: { create: startTopics() } } }))
  if (!['GET', 'HEAD'].includes(req.method)) limit(`wall:${user.id}`, 240, MINUTE)
  return { user, wall }
}

async function whole(tx: Tx, userId: string) {
  const wall = await tx.wall.findUniqueOrThrow({ where: { ownerId: userId }, include: { topics: true, owner: true, purchases: itsSides } })
  const plus = isPlus(wall)
  return {
    ok: true,
    wall: {
      name: wall.owner.name,
      username: wall.owner.username,
      photo: photoPath(wall.owner.photoKey),
      bio: wall.bio,
      plan: plus ? 'plus' : 'free',
      extensions: sidesFrom(wall.purchases),
      claimed: await claimedBy(tx, userId),
      private: wall.friendsOnly,
      closed: wall.closed,
      teamClosed: teamClosing(wall),
      deletesUsed: wall.deletedCount,
      topics: inOrder(wall.topics),
      photoAt: { x: wall.photoX, y: wall.photoY },
    },
    notes: (await notesOf(tx, wall.id)).map((n) => noteView(n, { id: userId, ownerId: userId, plus })),
  }
}

mine.get('/', async (req, res) => {
  const { user } = await mineOf(req, res)
  res.set('cache-control', 'no-store').json(await whole(db, user.id))
})

// Name, bio, who can see it, closed: any of them.
mine.patch('/', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  const body = (req.body ?? {}) as Record<string, unknown>
  const change: Prisma.WallUpdateInput = {}
  if ('bio' in body) {
    const bio = text(req, 'bio').replace(/\s+/g, ' ')
    if (bio.length > 160) throw bad('bio', 'Use 160 characters or fewer.')
    change.bio = bio
  }
  for (const [key, field] of [['private', 'friendsOnly'], ['closed', 'closed']] as const) {
    if (!(key in body)) continue
    if (typeof body[key] !== 'boolean') throw bad(key, 'Choose one or the other.')
    change[field] = body[key]
  }
  if ('name' in body) {
    const name = text(req, 'name').replace(/\s+/g, ' ')
    if (!name || name.length > 60) throw bad('name', 'Use a name of 1 to 60 characters.')
    change.owner = { update: { name } }
  }
  await db.wall.update({ where: { id: wall.id }, data: change })
  res.json(await whole(db, user.id))
})

// The photo's bytes, as they are.
mine.put('/photo', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_PHOTO }), async (req, res) => {
  const { user } = await mineOf(req, res)
  limit(`photo:${user.id}`, 20, 10 * MINUTE)
  const key = await keepPhoto(req.body)
  try {
    await db.user.update({ where: { id: user.id }, data: { photoKey: key } })
  } catch (err) {
    await dropPhoto(key)
    throw err
  }
  // Only once the new one is in place.
  await dropPhoto(user.photoKey).catch((err) => console.error('old photo not removed:', err))
  res.json({ ok: true, photo: photoPath(key) })
})

/**
 * Edit mode: the photo, some notes, or the photo and the notes that stepped
 * aside for it. All of it happens, or none.
 */
mine.put('/layout', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  const body = (req.body ?? {}) as { photo?: { x?: unknown; y?: unknown }; notes?: unknown }
  const list = Array.isArray(body.notes) ? (body.notes as { id?: unknown; x?: unknown; y?: unknown }[]) : []
  if (list.length > 500) throw bad('place', 'Too many notes at once.')
  const to = new Map(list.map((n) => [String(n?.id), { x: px(n?.x), y: px(n?.y) }]))
  const at = body.photo ? { x: px(body.photo.x), y: px(body.photo.y) } : null
  await transact(async (tx) => {
    await lockWall(tx, wall.id)
    const now = await tx.wall.findUniqueOrThrow({ where: { id: wall.id } })
    const notes = await tx.note.findMany({ where: { wallId: wall.id, deletedAt: null }, select: { id: true, x: true, y: true, width: true, height: true, tilt: true } })
    const known = new Set(notes.map((n) => n.id))
    for (const id of to.keys()) if (!known.has(id)) throw new HttpError(409, 'changed', 'Your wall changed. Here it is as it is now.')
    const sides = await sidesOf(tx, wall.id)
    const photo = at ?? { x: now.photoX, y: now.photoY }
    if (at && !photoFits(at, now.bio, sides)) throw new HttpError(409, 'outside', "That's past your wall's edge.")
    // The photo moved: every note has to be clear of it.
    const wrong = problem(notes.map((n) => ({ ...n, ...to.get(n.id) })), at ? known : new Set(to.keys()), photo, now.bio, sides)
    if (wrong) throw new HttpError(409, wrong, wrong === 'overlap' ? "Something's already there. Notes can't overlap." : "That's past your wall's edge.")
    if (at) await tx.wall.update({ where: { id: wall.id }, data: { photoX: at.x, photoY: at.y } })
    for (const [id, p] of to) await tx.note.update({ where: { id }, data: p })
  })
  res.json(await whole(db, user.id))
})

// A note's reaction or topic (Wall+). null takes it off.
mine.patch('/notes/:id', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  plusOnly(wall)
  const note = await db.note.findFirst({ where: { id: req.params.id, wallId: wall.id, deletedAt: null }, select: { id: true } })
  if (!note) throw new HttpError(404, 'note', 'That note is gone.')
  const { reaction, topic } = (req.body ?? {}) as Record<string, unknown>
  if (reaction !== undefined) {
    if (reaction !== null && !REACTIONS.includes(reaction as string)) throw bad('reaction', 'Pick one of the reactions.')
    await transact(async (tx) => {
      await tx.reaction.deleteMany({ where: { noteId: note.id, userId: user.id } })
      if (reaction) await tx.reaction.create({ data: { noteId: note.id, userId: user.id, emoji: reaction as string } })
    })
  }
  if (topic !== undefined) {
    const found = topic === null ? null : await db.topic.findFirst({ where: { wallId: wall.id, name: String(topic) } })
    if (topic !== null && !found) throw bad('topic', "Your wall doesn't have that topic.")
    await db.note.update({ where: { id: note.id }, data: { topicId: found?.id ?? null } })
  }
  res.json(await whole(db, user.id))
})

// Take a note down. It's hidden, not erased (reports, the law).
mine.delete('/notes/:id', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  await transact(async (tx) => {
    await lockWall(tx, wall.id)
    const now = await tx.wall.findUniqueOrThrow({ where: { id: wall.id } })
    if (!isPlus(now) && now.deletedCount >= FREE_DELETES) throw new HttpError(403, 'plus', `You've used all ${FREE_DELETES} deletes on your free wall.`)
    const { count } = await tx.note.updateMany({ where: { id: req.params.id, wallId: wall.id, deletedAt: null }, data: { deletedAt: new Date(), deletedById: user.id } })
    if (!count) throw new HttpError(404, 'note', 'That note is gone.')
    await tx.wall.update({ where: { id: wall.id }, data: { deletedCount: { increment: 1 } } })
  })
  res.json(await whole(db, user.id))
})

mine.post('/topics', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  plusOnly(wall)
  const name = text(req, 'name').replace(/\s+/g, ' ')
  if (!name || name.length > 20) throw bad('topic', 'Use 1 to 20 letters.')
  await transact(async (tx) => {
    await lockWall(tx, wall.id)
    const have = await tx.topic.findMany({ where: { wallId: wall.id }, select: { name: true } })
    if (have.length >= MAX_TOPICS) throw new HttpError(409, 'full', `${MAX_TOPICS} topics is the most a wall can have.`)
    if (have.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, 'topic_taken', 'You have that topic already.')
    await tx.topic.create({ data: { wallId: wall.id, name } })
  })
  res.status(201).json(await whole(db, user.id))
})

// Its notes stay, without a topic.
mine.delete('/topics/:name', async (req, res) => {
  const { user, wall } = await mineOf(req, res)
  plusOnly(wall)
  // The database doesn't mind upper or lower case, so neither does this.
  if (DEFAULT_TOPICS.some((t) => t.toLowerCase() === req.params.name.trim().toLowerCase())) throw bad('topic', 'The built-in topics stay.')
  await db.topic.deleteMany({ where: { wallId: wall.id, name: req.params.name } })
  res.json(await whole(db, user.id))
})

// The notes you pinned on other walls, newest first. Only you see this list.
mine.get('/pinned', async (req, res) => {
  const { user } = await mineOf(req, res)
  const notes = await db.note.findMany({
    where: { authorId: user.id, OR: [{ deletedAt: null }, { heldFor: { not: null }, approvedAt: null, removedByTeam: false }], wall: { owner: { deletedAt: null, status: { not: 'BANNED' } } } },
    include: { wall: { select: { owner: { select: { username: true } } } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  res.set('cache-control', 'no-store').json({
    ok: true,
    notes: notes.map((n) => ({
      id: n.id,
      wall: n.wall.owner.username,
      message: n.message,
      anonymous: n.anonymous,
      // Waiting for the team: not on the wall yet.
      held: !!n.deletedAt,
      color: n.color.toLowerCase(),
      pinnedAt: n.createdAt.toISOString(),
    })),
  })
})
