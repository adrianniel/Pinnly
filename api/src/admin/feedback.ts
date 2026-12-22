import { Router } from 'express'
import { db, transact } from '../db.js'
import type { FeedbackStatus, Prisma } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { log, short, tellThem } from './log.js'
import { personView, seenPerson } from './people.js'
import { mustAdmin } from './session.js'

/* What people sent from the menu: reading it, saying where it stands, and writing back. */
export const inbox = Router()

/** The newest this many: the page filters and counts them itself. */
const MOST = 2000
const SET_TO = new Map<string, FeedbackStatus>([['read', 'READ'], ['planned', 'PLANNED'], ['fixed', 'FIXED'], ['closed', 'CLOSED']])

const seen = { user: seenPerson } satisfies Prisma.FeedbackInclude
export const feedbackView = (f: Prisma.FeedbackGetPayload<{ include: typeof seen }>) => ({
  id: f.id,
  kind: f.kind.toLowerCase(),
  message: f.message,
  page: f.page,
  // They said yes, and there's still someone to write to.
  mayReply: f.mayReply && !!f.user && !f.user.deletedAt,
  status: f.status.toLowerCase(),
  reply: f.reply,
  at: f.createdAt.getTime(),
  from: f.user ? personView(f.user) : null,
})

async function whole() {
  const [rows, total] = await Promise.all([db.feedback.findMany({ include: seen, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MOST }), db.feedback.count()])
  return { ok: true, total, feedback: rows.map(feedbackView) }
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

inbox.get('/', async (req, res) => {
  await mustAdmin(req, res)
  res.json(await whole())
})

inbox.post('/read-all', async (req, res) => {
  const admin = await mustAdmin(req, res)
  await transact(async (tx) => {
    const { count } = await tx.feedback.updateMany({ where: { status: 'NEW' }, data: { status: 'READ' } })
    if (count) await log(tx, admin, { area: 'feedback', action: 'Marked all feedback read', target: 'feedback', detail: `${count} message${count === 1 ? '' : 's'}` })
  })
  res.json(await whole())
})

inbox.post('/:id/:action', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const { id, action } = req.params
  if (action !== 'status' && action !== 'reply') throw new HttpError(404, 'action', "There's no such action.")
  const status = SET_TO.get(text(req, 'status'))
  if (action === 'status' && !status) throw bad('status', 'Choose where it stands.')
  const reply = text(req, 'text')
  if (action === 'reply' && (!reply || reply.length > 1000)) throw bad('text', 'Write a reply, in 1,000 characters or fewer.')
  const to = await transact(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Feedback WHERE id = ${id} FOR UPDATE`
    const f = await tx.feedback.findUnique({ where: { id }, include: { user: true } })
    if (!f) throw new HttpError(404, 'feedback', 'That message is gone.')
    if (action === 'status') {
      if (f.status === status) return null
      await tx.feedback.update({ where: { id }, data: { status } })
      await log(tx, admin, { area: 'feedback', action: `Marked feedback ${status!.toLowerCase()}`, target: `feedback ${short(id)}`, detail: clip(f.message, 60), userId: f.userId ?? undefined })
      return null
    }
    if (!f.mayReply || !f.user || f.user.deletedAt) throw new HttpError(403, 'no_reply', "They asked not to be contacted, or they're gone.")
    if (f.reply) throw new HttpError(409, 'replied', 'You replied to this already.')
    // Answered: it has been read.
    await tx.feedback.update({ where: { id }, data: { reply, repliedAt: new Date(), ...(f.status === 'NEW' ? { status: 'READ' } : {}) } })
    await log(tx, admin, { area: 'feedback', action: 'Replied to feedback', target: `@${f.user.username}`, detail: clip(reply, 120), userId: f.user.id })
    return { email: f.user.email, text: `You wrote to us: "${clip(f.message, 200)}"\n\n${reply}` }
  }, 'ReadCommitted')
  if (to) tellThem(to.email, to.text)
  res.json(await whole())
})
