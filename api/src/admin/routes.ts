import { Router } from 'express'
import { closeSession } from '../auth/session.js'
import { db } from '../db.js'
import { bad, text } from '../http.js'
import { limit } from '../limit.js'
import { content } from './content.js'
import { inbox } from './feedback.js'
import { log, logView, seenLog, type Entry } from './log.js'
import { income, overview } from './overview.js'
import { reports } from './reports.js'
import { adminState, enterCode, IDLE, mustAdmin, type Admin } from './session.js'
import { announcements, settings } from './site.js'
import { users } from './users.js'

/* The admin side. Everything here but the way in asks mustAdmin first. */
export const admin = Router()

admin.use((_req, res, next) => {
  res.set('cache-control', 'no-store')
  next()
})

const opened = async (user: Admin, since: Date) => ({
  ok: true,
  state: 'open',
  me: { name: user.name, username: user.username },
  since: since.getTime(),
  idleMinutes: IDLE / 60_000,
  waiting: await db.report.count({ where: { status: 'OPEN' } }),
})

/** Where this browser is: shut, at the code step, or in. */
admin.get('/session', async (req, res) => {
  const now = await adminState(req, res)
  if (now.state === 'open') res.json(await opened(now.session.user, now.session.adminSince!))
  else res.json({ ok: true, state: now.state })
})

admin.post('/code', async (req, res) => {
  limit(`admin-ip:${req.ip}`, 30, 10 * 60_000)
  const user = await enterCode(req, res, text(req, 'code'))
  await log(db, user, { area: 'session', action: 'Signed in', target: 'admin', detail: req.get('user-agent')?.slice(0, 200) })
  res.json(await opened(user, new Date()))
})

/** Still here: the 30 minutes start again. */
admin.post('/touch', async (req, res) => {
  await mustAdmin(req, res)
  res.json({ ok: true })
})

admin.post('/signout', async (req, res) => {
  const now = await adminState(req, res)
  if (now.state === 'open') await log(db, now.session.user, { area: 'session', action: 'Signed out', target: 'admin' })
  if (now.state !== 'none') await closeSession(req, res)
  res.json({ ok: true })
})

admin.get('/log', async (req, res) => {
  await mustAdmin(req, res)
  const [rows, total] = await Promise.all([db.adminLog.findMany({ ...seenLog, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1000 }), db.adminLog.count()])
  res.json({ ok: true, total, log: rows.map(logView) })
})

/** A copy saved to a file, which leaves no other trace. */
const EXPORTS: Record<string, { area: Entry['area']; action: string; target: string }> = {
  users: { area: 'users', action: 'Exported user list', target: 'users' },
  log: { area: 'site', action: 'Exported audit log', target: 'audit log' },
  income: { area: 'income', action: 'Exported transactions', target: 'income' },
  data: { area: 'users', action: 'Exported data', target: '' },
}
admin.post('/exported', async (req, res) => {
  const me = await mustAdmin(req, res)
  const what = text(req, 'what')
  if (!Object.hasOwn(EXPORTS, what)) throw bad('what', 'Say what was exported.')
  const e = EXPORTS[what]
  const person = what === 'data' ? await db.user.findUnique({ where: { username: text(req, 'username') }, select: { id: true, username: true } }) : null
  if (what === 'data' && !person) throw bad('username', 'There is no one by that name.')
  await log(db, me, { ...e, target: person ? `@${person.username}` : e.target, detail: text(req, 'detail').slice(0, 300) || undefined, userId: person?.id })
  res.json({ ok: true })
})

admin.use('/announcements', announcements)
admin.use('/content', content)
admin.use('/feedback', inbox)
admin.use('/income', income)
admin.use('/overview', overview)
admin.use('/reports', reports)
admin.use('/settings', settings)
admin.use('/users', users)
