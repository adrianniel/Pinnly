import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, db, emailOf, inbox, join, nameOf, PASSWORD } from './help.js'

const { makeAdmin } = await import('../src/admin/account.js')
const { codeAt, stepAt } = await import('../src/admin/totp.js')

/* The admin side: getting in, deciding on reports, and looking after accounts. */
let step = 0
/** Signed in as a team account made for this test. */
async function boss(n: string) {
  const secret = await makeAdmin(emailOf(n), PASSWORD, nameOf(n))
  const { cookie } = await call('/auth/login', { login: nameOf(n), password: PASSWORD })
  // Each code works once: this account hasn't used any.
  const at = await call('/admin/code', { code: codeAt(secret, stepAt(Date.now())) }, cookie)
  assert.equal(at.status, 200)
  return { cookie, secret }
}
const pin = async (wall: string, cookie: string, extra = {}) =>
  (await call(`/walls/${nameOf(wall)}/notes`, { message: `Hello ${++step}`, color: 'paper', sign: 'anonymous', x: 400, y: 0, height: 120, ...extra }, cookie)).body.id as string
const report = (wall: string, id: string, cookie: string) => call(`/walls/${nameOf(wall)}/notes/${id}/report`, { reason: 'hurtful' }, cookie)
const notesOn = async (wall: string) => (await call(`/walls/${nameOf(wall)}`)).body.notes as { id: string; x: number; y: number }[]
const find = (body: any, noteId: string) => body.reports.filter((r: any) => r.noteId === noteId)
const user = (n: string) => db.user.findUniqueOrThrow({ where: { username: nameOf(n) } })
const mails = (n: string) => inbox.filter((m) => m.to === emailOf(n) && m.subject.startsWith('A message'))

test('codes match the standard', () => {
  assert.equal(codeAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', stepAt(59_000)), '287082')
  assert.equal(codeAt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', stepAt(1_111_111_109_000)), '081804')
})

test('getting in takes the password, then a code', async () => {
  const secret = await makeAdmin(emailOf('a'), PASSWORD, nameOf('a'))
  const login = await call('/auth/login', { login: emailOf('a'), password: PASSWORD })
  assert.deepEqual(login.body, { ok: true, admin: true })
  const { cookie } = login
  const code = () => codeAt(secret, stepAt(Date.now()))
  assert.equal((await call('/admin/session', undefined, cookie)).body.state, 'code')
  for (const url of ['/admin/reports', '/admin/users', `/admin/users/${nameOf('a')}`, '/admin/log']) assert.equal((await call(url, undefined, cookie)).status, 401, `${url} before the code`)
  assert.equal((await call('/admin/users/x/ban', { why: 'x' }, cookie)).status, 401)
  assert.equal((await call('/admin/code', { code: '12345' }, cookie)).body.error, 'code')
  assert.equal((await call('/admin/code', { code: code() })).status, 401, 'a code alone is no way in')

  const at = code()
  assert.equal((await call('/admin/code', { code: at }, cookie)).body.state, 'open')
  assert.equal((await call('/admin/reports', undefined, cookie)).status, 200)
  const again = (await call('/auth/login', { login: nameOf('a'), password: PASSWORD })).cookie
  assert.equal((await call('/admin/code', { code: at }, again)).body.error, 'code', 'each code works once')

  assert.equal((await call('/auth/me', undefined, cookie)).body.user, null, 'and it is no one on the site itself')
  assert.equal((await call('/wall', undefined, cookie)).status, 401)
  assert.equal((await call('/admin/signout', {}, cookie)).status, 200)
  assert.equal((await call('/admin/reports', undefined, cookie)).status, 401)
})

test('wrong codes run out', async () => {
  const secret = await makeAdmin(emailOf('b'), PASSWORD, nameOf('b'))
  const { cookie } = await call('/auth/login', { login: nameOf('b'), password: PASSWORD })
  const right = codeAt(secret, stepAt(Date.now()))
  const wrong = right === '000000' ? '000001' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await call('/admin/code', { code: wrong }, cookie)).status, 400)
  assert.equal((await call('/admin/code', { code: right }, cookie)).status, 429)
})

test('it shuts by itself', async () => {
  const { cookie } = await boss('c')
  const id = (await user('c')).id
  const set = (data: object) => db.session.updateMany({ where: { userId: id }, data })
  await set({ adminUntil: new Date(Date.now() + 60_000) })
  await call('/admin/session', undefined, cookie)
  assert.ok((await db.session.findFirstOrThrow({ where: { userId: id } })).adminUntil!.getTime() < Date.now() + 61_000, "looking doesn't keep it open")
  await call('/admin/touch', {}, cookie)
  assert.ok((await db.session.findFirstOrThrow({ where: { userId: id } })).adminUntil!.getTime() > Date.now() + 29 * 60_000)
  await set({ adminUntil: new Date(Date.now() - 1000) })
  assert.equal((await call('/admin/users', undefined, cookie)).status, 401)
  assert.equal(await db.session.count({ where: { userId: id } }), 0)
})

test('no one else gets in', async () => {
  const [a, { cookie }] = [await join('d'), await boss('e')]
  for (const url of ['/admin/reports', '/admin/users', '/admin/log']) {
    assert.equal((await call(url, undefined, a)).status, 401)
    assert.equal((await call(url)).status, 401)
  }
  assert.equal((await call('/admin/session', undefined, a)).body.state, 'none')
  assert.equal((await call('/auth/me', undefined, a)).body.user.username, nameOf('d'), 'and asking signs no one out')
  await assert.rejects(makeAdmin(emailOf('d'), PASSWORD, nameOf('zz')), /already has/)
  await assert.rejects(makeAdmin(emailOf('zz'), PASSWORD, nameOf('d')), /already has/)
  assert.equal((await call(`/admin/users/${nameOf('e')}/ban`, { why: 'x' }, cookie)).status, 404, 'the team account is not a person here')
  assert.equal((await call(`/friends/${nameOf('e')}`, {}, a)).status, 404)
})

test('removing a note closes every report on it, and undo puts it all back', async () => {
  const [a, b, c, { cookie }] = [await join('f'), await join('g'), await join('h'), await boss('i')]
  const id = await pin('f', b)
  await report('f', id, a)
  await report('f', id, c)
  const seen = find((await call('/admin/reports', undefined, cookie)).body, id)
  assert.equal(seen.length, 2)
  assert.deepEqual([seen[0].sender.username, seen[0].anonymous, seen[0].alsoReported, seen[0].past, seen[0].status], [nameOf('g'), true, 1, 0, 'open'])

  const done = await call('/admin/reports/decide', { ids: [seen[0].id], kind: 'suspend', why: 'Bullying' }, cookie)
  assert.deepEqual(find(done.body, id).map((r: any) => [r.status, r.gone]), [['removed', true], ['removed', true]])
  assert.deepEqual(await notesOn('f'), [])
  assert.equal((await user('g')).status, 'SUSPENDED')
  assert.equal((await db.wall.findFirstOrThrow({ where: { owner: { username: nameOf('f') } } })).deletedCount, 0, "not one of the owner's deletes")
  assert.equal((await call(`/walls/${nameOf('f')}/notes`, { message: 'Again', color: 'paper', sign: 'anonymous', x: 400, y: 0, height: 120 }, b)).body.error, 'suspended')
  assert.match(mails('g').at(-1)!.subject, /Pinnly team/)
  assert.equal((await call('/admin/reports/decide', { ids: [seen[1].id], kind: 'dismiss', why: 'x' }, cookie)).body.error, 'decided')

  const undone = await call('/admin/reports/undo', { logs: done.body.logs }, cookie)
  assert.deepEqual(find(undone.body, id).map((r: any) => [r.status, r.gone]), [['open', false], ['open', false]])
  assert.deepEqual((await notesOn('f')).map((n) => [n.id, n.x]), [[id, 400]])
  assert.deepEqual([(await user('g')).status, (await user('g')).suspendedUntil], ['ACTIVE', null])
  assert.equal((await call('/admin/reports/undo', { logs: done.body.logs }, cookie)).body.error, 'undone')
})

test('a note goes back beside whatever took its place', async () => {
  const [a, b, { cookie }] = [await join('j'), await join('k'), await boss('l')]
  const id = await pin('j', b)
  await report('j', id, a)
  const r = find((await call('/admin/reports', undefined, cookie)).body, id)[0].id
  await call('/admin/reports/decide', { ids: [r], kind: 'remove', why: 'Spam' }, cookie)
  const other = await pin('j', b)
  assert.ok(other)
  const back = await call(`/admin/reports/${r}/reopen`, {}, cookie)
  assert.equal(find(back.body, id)[0].status, 'open')
  const [one, two] = await notesOn('j')
  assert.ok(Math.abs(one.x - two.x) >= 198 || Math.abs(one.y - two.y) >= 118, 'not on top of each other')
  assert.equal(Math.max(Math.abs(one.x), Math.abs(two.x)) <= 502, true, 'inside the wall')
})

test("a note its owner had deleted stays deleted", async () => {
  const [a, b, { cookie }] = [await join('m'), await join('n'), await boss('o')]
  const id = await pin('m', b)
  await report('m', id, a)
  await call(`/wall/notes/${id}`, undefined, a, { method: 'DELETE' })
  const r = find((await call('/admin/reports', undefined, cookie)).body, id)[0].id
  await call('/admin/reports/decide', { ids: [r], kind: 'remove', why: 'Spam' }, cookie)
  await call(`/admin/reports/${r}/reopen`, {}, cookie)
  assert.deepEqual(await notesOn('m'), [])
})

test('standing never gets lighter by a warning, and two decisions at once make one', async () => {
  const [a, b, { cookie }] = [await join('p'), await join('q'), await boss('r')]
  const id = await pin('p', b)
  await report('p', id, a)
  const r = find((await call('/admin/reports', undefined, cookie)).body, id)[0].id
  await call(`/admin/users/${nameOf('q')}/suspend`, { why: 'Spam', days: 30 }, cookie)
  const until = (await user('q')).suspendedUntil!.getTime()
  const both = await Promise.all(['warn', 'dismiss'].map((kind) => call('/admin/reports/decide', { ids: [r], kind, why: 'x' }, cookie)))
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409])
  assert.deepEqual([(await user('q')).status, (await user('q')).suspendedUntil!.getTime()], ['SUSPENDED', until])
  assert.equal((await call(`/admin/users/${nameOf('q')}/warn`, { why: 'x' }, cookie)).body.error, 'standing')
})

test('accounts: ban, restore, notes and messages, all logged', async () => {
  const [a, { cookie }] = [await join('s'), await boss('t')]
  const act = (action: string, body: object = {}) => call(`/admin/users/${nameOf('s')}/${action}`, body, cookie)
  assert.equal((await act('ban')).body.error, 'text', 'say why')
  assert.equal((await act('toString', { why: 'x' })).status, 404)
  assert.equal((await act('ban', { why: 'Threats' })).body.user.status, 'banned')
  assert.equal((await call('/auth/me', undefined, a)).body.user, null)
  assert.equal((await call(`/walls/${nameOf('s')}`)).status, 404)
  assert.equal((await act('restore', { why: 'Appeal accepted' })).body.user.status, 'active')
  assert.equal((await call(`/walls/${nameOf('s')}`)).status, 200)
  const noted = (await act('note', { text: 'Asked about a refund' })).body.teamNotes
  assert.equal(noted[0].text, 'Asked about a refund')
  assert.deepEqual((await act('unnote', { note: noted[0].id })).body.teamNotes, [])
  const last = await act('message', { text: 'Hello from us' })
  assert.equal(last.body.messages[0].text, 'Hello from us')
  assert.match(mails('s').at(-1)!.subject, /Pinnly team/)
  assert.deepEqual(last.body.history.map((h: any) => h.action), ['Sent message', 'Removed team note', 'Added team note', 'Restored to active', 'Banned'])
  const log = (await call('/admin/log', undefined, cookie)).body.log
  assert.ok(log.some((e: any) => e.action === 'Banned' && e.target === `@${nameOf('s')}` && e.detail === 'Threats'))
  const list = (await call('/admin/users', undefined, cookie)).body.users
  assert.ok(list.some((u: any) => u.username === nameOf('s')) && !list.some((u: any) => u.username === nameOf('t')))
})

test('deleting an account takes who they were, and keeps the notes', async () => {
  const [a, b, { cookie }] = [await join('u'), await join('v'), await boss('w')]
  const id = await pin('u', b, { sign: 'account' })
  await call(`/friends/${nameOf('u')}`, {}, b)
  const { id: userId } = await user('v')
  const del = (confirm: string) => call(`/admin/users/${nameOf('v')}/delete`, { why: 'They asked us to', confirm }, cookie)
  assert.equal((await del('someone')).body.error, 'confirm')
  assert.equal((await del(nameOf('v'))).body.user.deleted, true)
  const u = await db.user.findUniqueOrThrow({ where: { id: userId } })
  assert.doesNotMatch(JSON.stringify(u), new RegExp(`${nameOf('v')}|${emailOf('v')}|Test Person`))
  assert.deepEqual([u.passwordHash, u.photoKey, await db.session.count({ where: { userId } }), await db.friendship.count({ where: { requesterId: userId } })], [null, null, 0, 0])
  assert.equal((await call(`/walls/${nameOf('v')}`)).status, 404)
  const wall = (await call(`/walls/${nameOf('u')}`, undefined, a)).body.notes
  assert.deepEqual(wall.map((n: any) => [n.id, n.from, n.name]), [[id, null, 'Deleted account']])
  // Its email no longer says it's a test's: remove it here.
  await db.note.deleteMany({ where: { authorId: userId } })
  await db.user.delete({ where: { id: userId } })
})
