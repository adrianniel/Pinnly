import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, db, emailOf, inbox, join, nameOf, PASSWORD } from './help.js'

const { makeAdmin } = await import('../src/admin/account.js')
const { codeAt, stepAt } = await import('../src/admin/totp.js')

/* The rest of the admin side, and what it changes for everyone: settings, feedback, announcements, walls and notes, income. */
async function boss(n: string) {
  const secret = await makeAdmin(emailOf(n), PASSWORD, nameOf(n))
  const { cookie } = await call('/auth/login', { login: nameOf(n), password: PASSWORD })
  assert.equal((await call('/admin/code', { code: codeAt(secret, stepAt(Date.now())) }, cookie)).status, 200)
  return cookie
}
let spot = -1
/** Each in a place of its own: columns on both sides of the photo. */
const pin = (wall: string, cookie: string, extra = {}) => {
  spot++
  return call(`/walls/${nameOf(wall)}/notes`, { message: 'Hello there', color: 'paper', sign: 'account', x: [400, -400, 190, -190][Math.floor(spot / 9)], y: -500 + (spot % 9) * 122, height: 110, ...extra }, cookie)
}
const set = (cookie: string, what: string, value: unknown, why = '') => call('/admin/settings', { what, value, why }, cookie)
const notesOn = async (wall: string) => (await call(`/walls/${nameOf(wall)}`)).body.notes.map((n: any) => n.id) as string[]
const lastLog = () => db.adminLog.findFirstOrThrow({ where: { admin: { username: nameOf('boss') } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })

let team = ''
let ana = ''
let ben = ''
test('set up', async () => {
  team = await boss('boss')
  ana = await join('ana')
  ben = await join('ben')
})

test('only the team gets in', async () => {
  for (const url of ['overview', 'income', 'content/notes', 'content/walls', 'feedback', 'announcements', 'settings']) {
    assert.equal((await call(`/admin/${url}`, undefined, ana)).status, 401, url)
    assert.equal((await call(`/admin/${url}`)).status, 401, url)
    assert.equal((await call(`/admin/${url}`, undefined, team)).status, 200, url)
  }
  for (const url of ['settings', 'settings/signout-others', 'announcements', 'announcements/x', 'announcements/x/delete', 'feedback/read-all', 'feedback/x/reply', 'content/notes/x/hide', `content/walls/${nameOf('ana')}/close`])
    assert.equal((await call(`/admin/${url}`, { why: 'x', what: 'maintenance', value: true }, ana)).status, 401, url)
})

test('maintenance keeps everyone out but the team', async () => {
  assert.equal((await set(team, 'maintenance', true)).status, 400, 'it asks why')
  assert.equal((await set(team, 'maintenance', true, 'Fixing')).body.settings.maintenance, true)
  assert.equal((await call('/site')).body.maintenance, true)
  assert.equal((await call('/site', undefined, team)).body.maintenance, false)
  for (const url of [`/walls/${nameOf('ana')}`, '/wall', '/friends', '/feedback']) assert.equal((await call(url, undefined, ana)).body.error, 'maintenance', url)
  assert.equal((await call(`/walls/${nameOf('ana')}`, undefined, team)).status, 200)
  assert.equal((await call('/auth/login', { login: nameOf('ana'), password: PASSWORD })).status, 503)
  assert.equal((await call('/auth/login', { login: nameOf('ana'), password: 'wrong password' })).status, 401)
  assert.equal((await call('/auth/me', undefined, ana)).body.user.username, nameOf('ana'), 'no one is signed out by it')
  assert.equal((await call('/auth/login', { login: nameOf('boss'), password: PASSWORD })).body.admin, true, 'the team can always get in')
  await set(team, 'maintenance', false)
  assert.equal((await call('/wall', undefined, ana)).status, 200)
})

test('sign-ups can be paused', async () => {
  await set(team, 'signups', false)
  for (const step of ['start', 'verify', 'complete']) assert.equal((await call(`/auth/signup/${step}`, { email: emailOf('new'), password: PASSWORD })).body.error, 'signups')
  assert.equal((await call('/auth/login', { login: nameOf('ana'), password: PASSWORD })).status, 200)
  await set(team, 'signups', true)
  assert.equal((await call('/auth/signup/start', { email: emailOf('new'), password: PASSWORD })).status, 200)
})

test('no anonymous notes, a wait for new accounts, and so many an hour', async () => {
  await set(team, 'anonymous', false)
  assert.equal((await pin('ana', ben, { sign: 'anonymous' })).body.error, 'anonymous')
  assert.equal((await pin('ana', ben, { sign: 'name', name: 'Someone' })).body.error, 'anonymous')
  assert.equal((await pin('ana', ben)).status, 201)
  await set(team, 'anonymous', true)

  assert.equal((await set(team, 'limits', { newAccountWait: 999, pinsPerHour: 5 })).status, 400)
  await set(team, 'limits', { newAccountWait: 2, pinsPerHour: 20 })
  const early = await pin('ana', ben)
  assert.equal(early.body.error, 'new_account')
  await db.user.update({ where: { username: nameOf('ben') }, data: { createdAt: new Date(Date.now() - 3 * 3600_000) } })
  assert.equal((await pin('ana', ben)).status, 201)
  await set(team, 'limits', { newAccountWait: 0, pinsPerHour: 3 })
  assert.equal((await pin('ana', ben)).status, 201)
  assert.equal((await pin('ana', ben)).body.error, 'too_many')
  await set(team, 'limits', { newAccountWait: 0, pinsPerHour: 100 })
  assert.match((await lastLog()).detail!, /Notes per hour from 3 to 100/)
})

test('a note with a blocked word waits for the team', async () => {
  await set(team, 'addWords', ['Bit.ly', ' free   load ', 'bit.ly'])
  assert.deepEqual((await call('/admin/settings', undefined, team)).body.settings.blockedWords, ['bit.ly', 'free load'])
  const held = await pin('ana', ben, { message: 'FREE  LOAD here', sign: 'anonymous' })
  assert.equal(held.status, 201)
  assert.equal(held.body.held, true)
  const { id } = held.body
  assert.ok(!(await notesOn('ana')).includes(id))
  assert.ok(!(await call('/wall', undefined, ana)).body.notes.some((n: any) => n.id === id), 'its owner isn\'t shown it either')
  assert.equal((await call('/wall/pinned', undefined, ben)).body.notes.find((n: any) => n.id === id).held, true)
  assert.equal((await pin('ana', ben, { sign: 'name', name: 'bit.ly/x' })).body.held, true, 'in the name it is signed with too')

  const list = (await call(`/admin/content/notes?filter=held&wall=${nameOf('ana')}`, undefined, team)).body
  assert.equal(list.counts.held, 2)
  assert.deepEqual(list.notes.map((n: any) => n.state), ['held', 'held'])
  assert.equal(list.notes.find((n: any) => n.id === id).sender.username, nameOf('ben'))
  // Two at once: approved once.
  const both = await Promise.all([1, 2].map(() => call(`/admin/content/notes/${id}/approve`, {}, team)))
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  assert.ok((await notesOn('ana')).includes(id))
  await call(`/wall/notes/${id}`, undefined, ana, { method: 'DELETE' })
  assert.equal((await call(`/admin/content/notes?q=${id.slice(-6)}`, undefined, team)).body.notes[0].state, 'gone', 'taken down by its owner, not held again')
  await set(team, 'removeWord', 'bit.ly')
  await set(team, 'removeWord', 'free load')
  assert.equal((await pin('ana', ben, { message: 'bit.ly/ok' })).body.held, false)
})

test('hiding a note, and bringing it back', async () => {
  const { id } = (await pin('ana', ben, { message: '100% sure' })).body
  assert.equal((await call(`/admin/content/notes/${id}/hide`, {}, team)).status, 400)
  assert.equal((await call(`/admin/content/notes/${id}/hide`, { why: 'Spam' }, team)).status, 200)
  assert.ok(!(await notesOn('ana')).includes(id))
  const found = (await call(`/admin/content/notes?filter=hidden&q=${encodeURIComponent('0% s')}`, undefined, team)).body.notes
  assert.deepEqual(found.map((n: any) => n.id), [id])
  assert.equal((await call(`/admin/content/notes?q=${encodeURIComponent('1%e')}&wall=${nameOf('ana')}`, undefined, team)).body.total, 0, '% is only a character')
  assert.equal((await call(`/admin/content/notes/${id}/unhide`, {}, team)).status, 200)
  assert.ok((await notesOn('ana')).includes(id))

  // Removed over a report: the report is what brings it back.
  await call(`/walls/${nameOf('ana')}/notes/${id}/report`, { reason: 'spam' }, ana)
  const r = await db.report.findFirstOrThrow({ where: { noteId: id } })
  await call('/admin/reports/decide', { ids: [r.id], kind: 'remove', why: 'Spam' }, team)
  assert.equal((await call(`/admin/content/notes/${id}/unhide`, {}, team)).body.error, 'report')
  assert.equal((await call(`/admin/reports/${r.id}/reopen`, {}, team)).status, 200)
  assert.ok((await notesOn('ana')).includes(id))
})

test('closing a wall to new notes', async () => {
  const wall = `/admin/content/walls/${nameOf('ana')}`
  assert.equal((await call(`${wall}/close`, { hours: 5, why: 'x' }, team)).status, 400)
  await call(`${wall}/close`, { hours: 24, why: 'Pile-on' }, team)
  assert.equal((await call(`${wall}/close`, { hours: 24, why: 'Pile-on' }, team)).status, 409)
  assert.equal((await call(`/walls/${nameOf('ana')}`)).body.wall.closed, true)
  assert.equal((await pin('ana', ben)).body.error, 'closed')
  const mine = (await call('/wall', { closed: false }, ana, { method: 'PATCH' })).body.wall
  assert.ok(mine.teamClosed.until > Date.now() + 23 * 3600_000)
  assert.equal((await pin('ana', ben)).body.error, 'closed', "its owner can't open it")
  await db.wall.updateMany({ where: { owner: { username: nameOf('ana') } }, data: { teamClosedUntil: new Date(Date.now() - 1000) } })
  assert.equal((await pin('ana', ben)).status, 201, 'it opens by itself')
  await call(`${wall}/close`, { hours: 0, why: 'Reports' }, team)
  assert.deepEqual((await call('/admin/content/walls', undefined, team)).body.walls.find((w: any) => w.owner.username === nameOf('ana')).team, { until: null })
  assert.equal((await call(`${wall}/reopen`, {}, team)).status, 200)
  assert.equal((await pin('ana', ben)).status, 201)
})

test('feedback goes to the team, and an answer comes back', async () => {
  assert.equal((await call('/feedback', { kind: 'problem', message: 'x' })).status, 401)
  assert.equal((await call('/feedback', { kind: 'nope', message: 'x' }, ana)).status, 400)
  await call('/feedback', { kind: 'problem', message: 'My photo is gone', page: 'https://evil.example/x', reply: true }, ana)
  await call('/feedback', { kind: 'other', message: 'No answer needed', page: '/wall' }, ben)
  assert.equal((await call('/feedback', undefined, ben)).body.sent.length, 1, 'only your own')
  const all = (await call('/admin/feedback', undefined, team)).body.feedback
  const a = all.find((f: any) => f.message === 'My photo is gone')
  const b = all.find((f: any) => f.message === 'No answer needed')
  assert.deepEqual([a.page, a.mayReply, a.status, b.page, b.mayReply], ['/', true, 'new', '/wall', false])
  assert.equal((await call(`/admin/feedback/${b.id}/reply`, { text: 'Hi' }, team)).body.error, 'no_reply')
  await call(`/admin/feedback/${a.id}/reply`, { text: 'Fixed now, sorry!' }, team)
  assert.equal((await call(`/admin/feedback/${a.id}/reply`, { text: 'Again' }, team)).body.error, 'replied')
  await call(`/admin/feedback/${a.id}/status`, { status: 'fixed' }, team)
  const [mine] = (await call('/feedback', undefined, ana)).body.sent
  assert.deepEqual([mine.status, mine.reply], ['fixed', 'Fixed now, sorry!'])
  assert.ok(inbox.some((m) => m.to === emailOf('ana') && /Pinnly team/.test(m.subject)))
})

test('announcements: the newest live one for each kind of wall', async () => {
  const post = async (title: string, audience: string, active = true) => {
    const a = (await call('/admin/announcements', { title, body: 'Words', audience, active }, team)).body.announcements[0]
    // The clock is kept to the millisecond: each a little later than the last.
    await new Promise((r) => setTimeout(r, 5))
    return a
  }
  const seen = async () => {
    const { free, plus } = (await call('/site')).body.announcements
    return [free?.title, plus?.title]
  }
  const ids: string[] = []
  try {
    assert.equal((await call('/admin/announcements', { title: '', body: 'x', audience: 'free', active: true }, team)).status, 400)
    const all = await post('T-all', 'everyone')
    const free = await post('T-free', 'free')
    ids.push(all.id, free.id, (await post('T-off', 'everyone', false)).id)
    assert.deepEqual(await seen(), ['T-free', 'T-all'])
    await call(`/admin/announcements/${free.id}`, { title: 'T-free', body: 'Words', audience: 'free', active: false }, team)
    assert.deepEqual(await seen(), ['T-all', 'T-all'])
    assert.equal((await call(`/admin/announcements/${all.id}/delete`, { why: 'Old' }, team)).status, 200)
    assert.match((await lastLog()).detail!, /Old\. It said: Words/)
  } finally {
    await db.announcement.deleteMany({ where: { id: { in: ids } } })
  }
})

test('prices and rewards, two changes at once', async () => {
  assert.equal((await set(team, 'prices', { extensionPrice: 0, revealPrice: 99 }, 'x')).status, 400)
  assert.equal((await set(team, 'prices', { extensionPrice: 59, revealPrice: 99 })).status, 400, 'prices ask why')
  const done = await Promise.all([set(team, 'prices', { extensionPrice: 59, revealPrice: 99 }, 'Promo'), set(team, 'rewards', { extensionReward: 10, revealReward: 40 }), set(team, 'addWords', ['one1']), set(team, 'addWords', ['two2'])])
  assert.deepEqual(done.map((r) => r.status), [200, 200, 200, 200])
  const { prices, rewards } = (await call('/site')).body
  assert.deepEqual([prices, rewards], [{ extension: 59, reveal: 99 }, { extension: 10, reveal: 40 }])
  assert.equal((await call('/admin/settings', undefined, team)).body.settings.blockedWords.length, 2)
  const n = await db.adminLog.count({ where: { admin: { username: nameOf('boss') } } })
  await set(team, 'rewards', { extensionReward: 10, revealReward: 40 })
  assert.equal(await db.adminLog.count({ where: { admin: { username: nameOf('boss') } } }), n, 'nothing changed, nothing logged')
})

test('signing the team out everywhere else', async () => {
  const other = (await call('/auth/login', { login: nameOf('boss'), password: PASSWORD })).cookie
  assert.equal((await call('/admin/session', undefined, other)).body.state, 'code')
  assert.equal((await call('/admin/settings/signout-others', { why: 'Lost phone' }, team)).status, 200)
  assert.equal((await call('/admin/session', undefined, other)).body.state, 'none')
  assert.equal((await call('/admin/session', undefined, team)).body.state, 'open')
})

test('income and the overview count real payments', async () => {
  const { id } = await db.user.findUniqueOrThrow({ where: { username: nameOf('ana') } })
  const base = (await call('/admin/overview', undefined, team)).body
  const made = await Promise.all(
    ([['PAID', 'WALL_EXTENSION', 4900], ['PAID', 'REVEAL', 9900], ['REFUNDED', 'REVEAL', 9900], ['PENDING', 'REVEAL', 9900]] as const).map(([status, kind, amountCentavos]) =>
      db.purchase.create({ data: { userId: id, kind, status, amountCentavos, paidAt: status === 'PENDING' ? null : new Date() } }),
    ),
  )
  try {
    const mine = (await call('/admin/income', undefined, team)).body.payments.filter((p: any) => p.from?.username === nameOf('ana'))
    assert.deepEqual(mine.map((p: any) => `${p.status} ${p.product} ${p.amount}`).sort(), ['paid extension 49', 'paid reveal 99', 'pending reveal 99', 'refunded reveal 99'])
    const now = (await call('/admin/overview', undefined, team)).body
    assert.equal(now.sales.length - base.sales.length, 2)
    assert.equal(now.users.paying - base.users.paying, 1)
    assert.ok(now.users.on >= 2)
  } finally {
    await db.purchase.deleteMany({ where: { id: { in: made.map((p) => p.id) } } })
  }
})
