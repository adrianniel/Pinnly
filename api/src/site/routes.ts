import { Router } from 'express'
import { mustUser } from '../auth/session.js'
import { db } from '../db.js'
import type { Audience, FeedbackKind } from '../generated/prisma/client.js'
import { bad, text } from '../http.js'
import { limit } from '../limit.js'
import { getSite, isTeam } from './settings.js'

/** What every page needs to know: whether the site is up, what's allowed, the prices, and the team's announcements. */
export const site = Router()

const newest = (audience: Audience) =>
  db.announcement.findFirst({ where: { active: true, audience: { in: ['EVERYONE', audience] } }, select: { id: true, title: true, body: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })

site.get('/', async (req, res) => {
  const [s, free, plus] = await Promise.all([getSite(), newest('FREE'), newest('PLUS')])
  res.set('cache-control', 'no-store').json({
    ok: true,
    maintenance: s.maintenance && !(await isTeam(req, res)),
    signups: s.signups,
    anonymous: s.anonymous,
    prices: { extension: s.extensionPrice, reveal: s.revealPrice },
    rewards: { extension: s.extensionReward, reveal: s.revealReward },
    announcements: { free, plus },
  })
})

/* Feedback and suggestions: sending one, and what you've sent, with the team's answers. */
export const feedback = Router()

const KINDS = new Map<string, FeedbackKind>([['suggestion', 'SUGGESTION'], ['problem', 'PROBLEM'], ['other', 'OTHER']])

const sentBy = async (userId: string) => ({
  ok: true,
  sent: (await db.feedback.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 20 })).map((f) => ({
    id: f.id,
    kind: f.kind.toLowerCase(),
    message: f.message,
    at: f.createdAt.getTime(),
    status: f.status.toLowerCase(),
    reply: f.reply,
  })),
})

feedback.get('/', async (req, res) => {
  const user = await mustUser(req, res)
  res.set('cache-control', 'no-store').json(await sentBy(user.id))
})

feedback.post('/', async (req, res) => {
  const user = await mustUser(req, res)
  limit(`feedback:${user.id}`, 10, 60 * 60_000)
  const kind = KINDS.get(text(req, 'kind'))
  if (!kind) throw bad('kind', 'Choose what it is.')
  const message = text(req, 'message')
  if (!message || message.length > 1000) throw bad('message', 'Write 1 to 1,000 characters.')
  // A page of this site, and only its path: the team opens it from the inbox.
  const page = text(req, 'page')
  await db.feedback.create({ data: { userId: user.id, kind, message, page: /^\/(?![/\\])[\w\-./@%]{0,198}$/.test(page) ? page : '/', mayReply: req.body.reply === true } })
  res.status(201).json(await sentBy(user.id))
})
