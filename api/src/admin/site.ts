import { Router, type Request } from 'express'
import { sessionOf } from '../auth/session.js'
import { db, transact } from '../db.js'
import type { Audience, Prisma } from '../generated/prisma/client.js'
import { bad, HttpError, text } from '../http.js'
import { HERE } from '../friends/pair.js'
import { DEFAULTS, getSite, SITE_ID, type Site } from '../site/settings.js'
import { log } from './log.js'
import { mustAdmin } from './session.js'

const whyFrom = (v: string) => {
  if (!v || v.length > 300) throw bad('why', 'Write why, in 300 characters or fewer.')
  return v
}

/* ------------------------------------------------------------ Announcements */

export const announcements = Router()

const AUDIENCE = new Map<string, Audience>([['everyone', 'EVERYONE'], ['free', 'FREE'], ['plus', 'PLUS']])
const SAID: Record<Audience, string> = { EVERYONE: 'Everyone', FREE: 'Free walls', PLUS: 'Wall+ walls' }

async function board() {
  const [rows, free, plus] = await Promise.all([
    db.announcement.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 500 }),
    db.wall.count({ where: { owner: HERE, extensions: 0 } }),
    db.wall.count({ where: { owner: HERE, extensions: { gt: 0 } } }),
  ])
  return {
    ok: true,
    reach: { everyone: free + plus, free, plus },
    announcements: rows.map((a) => ({ id: a.id, title: a.title, body: a.body, audience: a.audience.toLowerCase(), active: a.active, at: a.createdAt.getTime() })),
  }
}

function written(req: Request) {
  const title = text(req, 'title').replace(/\s+/g, ' ')
  const body = text(req, 'body')
  const audience = AUDIENCE.get(text(req, 'audience'))
  if (!title || title.length > 60) throw bad('title', 'Write a title, in 60 characters or fewer.')
  if (!body || body.length > 200) throw bad('body', 'Write a message, in 200 characters or fewer.')
  if (!audience) throw bad('audience', 'Choose who sees it.')
  if (typeof req.body.active !== 'boolean') throw bad('active', 'Choose if it is live.')
  return { title, body, audience, active: req.body.active as boolean }
}
const quote = (t: string) => `"${t.length > 40 ? `${t.slice(0, 39)}…` : t}"`

announcements.get('/', async (req, res) => {
  await mustAdmin(req, res)
  res.json(await board())
})

announcements.post('/', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const data = written(req)
  await transact(async (tx) => {
    await tx.announcement.create({ data })
    await log(tx, admin, { area: 'site', action: data.active ? 'Posted announcement' : 'Saved announcement (off)', target: quote(data.title), detail: `For ${SAID[data.audience]}, ${data.active ? 'live now' : 'not live yet'}` })
  })
  res.status(201).json(await board())
})

announcements.post('/:id', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const data = written(req)
  await transact(async (tx) => {
    const was = await tx.announcement.findUnique({ where: { id: req.params.id } })
    if (!was) throw new HttpError(404, 'announcement', 'That announcement is gone.')
    const what = [
      was.title !== data.title && 'title',
      was.body !== data.body && 'message',
      was.audience !== data.audience && `audience from ${SAID[was.audience]} to ${SAID[data.audience]}`,
      was.active !== data.active && (data.active ? 'turned on' : 'turned off'),
    ].filter(Boolean)
    if (!what.length) return
    await tx.announcement.update({ where: { id: was.id }, data })
    const only = what.length === 1 && was.active !== data.active
    await log(tx, admin, { area: 'site', action: only ? `Turned ${data.active ? 'on' : 'off'} announcement` : 'Edited announcement', target: quote(data.title), detail: only ? undefined : `Changed ${what.join(', ')}` })
  })
  res.json(await board())
})

announcements.post('/:id/delete', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const why = whyFrom(text(req, 'why'))
  await transact(async (tx) => {
    const was = await tx.announcement.findUnique({ where: { id: req.params.id } })
    if (!was) throw new HttpError(404, 'announcement', 'That announcement is gone.')
    await tx.announcement.delete({ where: { id: was.id } })
    // What it said stays in the log.
    await log(tx, admin, { area: 'site', action: 'Deleted announcement', target: quote(was.title), detail: `${why}. It said: ${was.body}` })
  })
  res.json(await board())
})

/* ------------------------------------------------------------ Settings */

export const settings = Router()

/** What each group's changes are logged against, to show when it last changed. */
const TARGETS = {
  site: ['Maintenance mode', 'New sign-ups', 'Anonymous notes'],
  safety: ['Blocked words', 'Safety limits'],
  prices: ['Prices'],
  rewards: ['Rewards'],
}

async function sheet(adminId: string) {
  const mine = { area: 'session', adminId } satisfies Prisma.AdminLogWhereInput
  const [site, signIns, out, ...last] = await Promise.all([
    getSite(),
    db.adminLog.findMany({ where: { ...mine, action: 'Signed in' }, orderBy: { createdAt: 'desc' }, take: 3, select: { id: true, createdAt: true } }),
    db.adminLog.findFirst({ where: { ...mine, action: 'Signed out on every device' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ...Object.values(TARGETS).map((target) => db.adminLog.findFirst({ where: { area: 'site', action: 'Changed setting', target: { in: target } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, detail: true } })),
  ])
  const { id: _, ...rest } = site
  return {
    ok: true,
    settings: rest,
    changed: Object.fromEntries(Object.keys(TARGETS).map((k, i) => [k, last[i] ? { at: last[i].createdAt.getTime(), detail: last[i].detail } : null])),
    signIns: signIns.map((e) => ({ id: e.id, at: e.createdAt.getTime() })),
    signedOutAll: out?.createdAt.getTime() ?? null,
  }
}

const onOff = (b: boolean) => (b ? 'on' : 'off')
const peso = (n: number) => `₱${n.toLocaleString('en-US')}`

type Change = { data: Partial<Omit<Site, 'id'>>; target: string; detail: string }
const flip = (key: 'maintenance' | 'signups' | 'anonymous', target: string) => (was: Site, v: unknown, why: () => string): Change => {
  if (typeof v !== 'boolean') throw bad(key, 'Choose one or the other.')
  return { data: { [key]: v }, target, detail: `From ${onOff(was[key])} to ${onOff(v)}${key === 'maintenance' && v ? `. Why: ${why()}` : ''}` }
}
/** Some whole numbers changed together, each within its limits. */
function numbers(was: Site, v: unknown, rules: { key: 'newAccountWait' | 'pinsPerHour' | 'extensionPrice' | 'revealPrice' | 'extensionReward' | 'revealReward'; name: string; min: number; max: number; as?: (n: number) => string }[]) {
  const given = (v ?? {}) as Record<string, unknown>
  const data: Change['data'] = {}
  const parts: string[] = []
  for (const { key, name, min, max, as = String } of rules) {
    const n = given[key]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw bad(key, `${name}: use a whole number from ${min} to ${max.toLocaleString('en-US')}.`)
    if (n === was[key]) continue
    data[key] = n
    parts.push(`${name} from ${as(was[key])} to ${as(n)}`)
  }
  return { data, detail: parts.join('; ') }
}

/** One thing at a time, by name. */
const CHANGES: Record<string, (was: Site, v: unknown, why: () => string) => Change> = {
  maintenance: flip('maintenance', 'Maintenance mode'),
  signups: flip('signups', 'New sign-ups'),
  anonymous: flip('anonymous', 'Anonymous notes'),
  addWords(was, v) {
    const typed = Array.isArray(v) ? v.map((w) => (typeof w === 'string' ? w.trim().toLowerCase().replace(/\s+/g, ' ') : '')) : []
    if (!typed.length || typed.some((w) => w.length < 2 || w.length > 40)) throw bad('words', 'Use 2 to 40 characters for each word.')
    const fresh = [...new Set(typed)].filter((w) => !was.blockedWords.includes(w))
    const next = [...was.blockedWords, ...fresh]
    if (next.length > 500) throw bad('words', '500 blocked words is the most.')
    return { data: fresh.length ? { blockedWords: next } : {}, target: 'Blocked words', detail: `Added ${fresh.map((w) => `"${w}"`).join(', ')} (${next.length} in all)` }
  },
  removeWord(was, v) {
    const next = was.blockedWords.filter((w) => w !== v)
    return { data: next.length < was.blockedWords.length ? { blockedWords: next } : {}, target: 'Blocked words', detail: `Removed "${String(v).slice(0, 40)}" (${next.length} in all)` }
  },
  limits: (was, v) => ({
    target: 'Safety limits',
    ...numbers(was, v, [
      { key: 'newAccountWait', name: 'New account wait', min: 0, max: 168, as: (n) => `${n}h` },
      { key: 'pinsPerHour', name: 'Notes per hour', min: 1, max: 500 },
    ]),
  }),
  prices(was, v, why) {
    const { data, detail } = numbers(was, v, [
      // SikatPay takes nothing under ₱20.
      { key: 'extensionPrice', name: 'Wall+ extension', min: 20, max: 9999, as: peso },
      { key: 'revealPrice', name: 'Reveal', min: 20, max: 9999, as: peso },
    ])
    return { data, target: 'Prices', detail: `${detail}. Why: ${why()}` }
  },
  rewards: (was, v) => ({
    target: 'Rewards',
    ...numbers(was, v, [
      { key: 'extensionReward', name: 'Friends for a free extension', min: 1, max: 500 },
      { key: 'revealReward', name: 'Friends for a free Reveal', min: 1, max: 500 },
    ]),
  }),
}

settings.get('/', async (req, res) => {
  const admin = await mustAdmin(req, res)
  res.json(await sheet(admin.id))
})

settings.post('/', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const what = text(req, 'what')
  if (!Object.hasOwn(CHANGES, what)) throw bad('what', 'Choose what to change.')
  // There from here on, so it can be locked: two changes at once would lose one.
  const { id, ...start } = DEFAULTS
  await db.siteSettings.upsert({ where: { id }, update: {}, create: { id, ...start } })
  await transact(async (tx) => {
    await tx.$queryRaw`SELECT id FROM SiteSettings WHERE id = ${SITE_ID} FOR UPDATE`
    const { data, target, detail } = CHANGES[what](await getSite(tx), req.body.value, () => whyFrom(text(req, 'why')))
    if (!Object.keys(data).length) return
    await tx.siteSettings.update({ where: { id: SITE_ID }, data })
    await log(tx, admin, { area: 'site', action: 'Changed setting', target, detail })
  }, 'ReadCommitted')
  res.json(await sheet(admin.id))
})

/** Every other browser the team account is on is signed out. This one stays. */
settings.post('/signout-others', async (req, res) => {
  const admin = await mustAdmin(req, res)
  const why = whyFrom(text(req, 'why'))
  const here = await sessionOf(req)
  await transact(async (tx) => {
    const { count } = await tx.session.deleteMany({ where: { userId: admin.id, id: { not: here!.id } } })
    await log(tx, admin, { area: 'session', action: 'Signed out on every device', target: 'admin', detail: `${why}. ${count} signed out; this device stayed` })
  })
  res.json(await sheet(admin.id))
})
