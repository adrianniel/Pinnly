import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, codeFor, db, emailOf, finish, inbox, join, nameOf, PASSWORD, start } from './help.js'

/* Changing your username, deleting your account, and who's on a wall. */
const rename = (cookie: string, username: string) => call('/auth/username', { username }, cookie, { method: 'PATCH' })
const gone = (cookie: string, confirm: string, password = PASSWORD) => call('/auth/delete', { confirm, password }, cookie)
const DAY = 24 * 60 * 60_000

test('a new username: old links still work, no one else gets the old one, and you can go back', async () => {
  const ana = await join('ana')
  await join('ben')
  assert.equal((await rename('', nameOf('ana2'))).status, 401)
  assert.equal((await rename(ana, 'no spaces')).status, 400)
  assert.equal((await rename(ana, 'admin')).status, 409)
  assert.equal((await rename(ana, nameOf('ben'))).body.error, 'username_taken')
  assert.equal((await rename(ana, nameOf('ana'))).status, 200, 'the same one changes nothing')

  const done = await rename(ana, `@${nameOf('ana2').toUpperCase()}`)
  assert.deepEqual([done.status, done.body.user.username], [200, nameOf('ana2')])
  assert.equal((await call('/auth/me', undefined, ana)).body.user.username, nameOf('ana2'), 'still signed in')
  assert.equal((await call(`/walls/${nameOf('ana')}`)).body.wall.username, nameOf('ana2'))
  assert.equal((await call(`/auth/username/${nameOf('ana')}`)).body.free, false)
  assert.equal((await rename(await join('cat'), nameOf('ana'))).body.error, 'username_taken')
  assert.equal((await finish('dan', await start('dan'), { username: nameOf('ana') })).status, 409)

  assert.equal((await rename(ana, nameOf('ana3'))).body.error, 'renamed')
  assert.equal((await rename(ana, nameOf('ana'))).body.user.username, nameOf('ana'))
  assert.equal((await call(`/walls/${nameOf('ana2')}`)).status, 404)
})

test('after two weeks the old username is free, and another can be picked', async () => {
  const eve = await join('eve')
  await rename(eve, nameOf('eve2'))
  await db.user.update({ where: { username: nameOf('eve2') }, data: { renamedAt: new Date(Date.now() - 15 * DAY) } })
  assert.equal((await call(`/walls/${nameOf('eve')}`)).status, 404)
  assert.equal((await rename(eve, nameOf('eve3'))).status, 200)
  assert.equal((await rename(await join('fay'), nameOf('eve'))).status, 200)
})

test('two people changing to one username at once: one gets it', async () => {
  const [g, h] = [await join('gil'), await join('hal')]
  const both = await Promise.all([rename(g, nameOf('both')), rename(h, nameOf('both'))])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
})

test('delete your own account', async () => {
  const [ivy, joy] = [await join('ivy'), await join('joy')]
  const pinned = await call(`/walls/${nameOf('joy')}/notes`, { message: 'Hello there', color: 'paper', sign: 'account', x: 400, y: 0, height: 110 }, ivy)
  assert.equal(pinned.status, 201)
  await call(`/friends/${nameOf('ivy')}`, {}, joy)
  await call(`/friends/${nameOf('joy')}/accept`, {}, ivy)
  const row = await db.user.findUniqueOrThrow({ where: { email: emailOf('ivy') } })

  assert.equal((await gone('', nameOf('ivy'))).status, 401)
  assert.equal((await gone(ivy, nameOf('ivy'), 'wrong password')).body.error, 'password')
  assert.equal((await gone(ivy, 'someone')).body.error, 'confirm')
  const other = await call('/auth/login', { login: emailOf('ivy'), password: PASSWORD })
  assert.equal((await gone(ivy, nameOf('ivy'))).status, 200)
  assert.match(inbox.findLast((m) => m.to === emailOf('ivy'))!.subject, /deleted/)

  for (const c of [ivy, other.cookie]) assert.equal((await call('/auth/me', undefined, c)).body.user, null)
  assert.equal((await call('/auth/login', { login: emailOf('ivy'), password: PASSWORD })).status, 401)
  assert.equal((await call(`/walls/${nameOf('ivy')}`)).status, 404)
  assert.deepEqual((await call('/friends', undefined, joy)).body.friends, [])
  const note = (await call(`/walls/${nameOf('joy')}`)).body.notes[0]
  assert.deepEqual([note.message, note.from, note.name], ['Hello there', null, 'Deleted account'])
  const left = await db.user.findUniqueOrThrow({ where: { id: row.id } })
  assert.ok(left.deletedAt && !left.passwordHash && !left.email.includes('ivy') && !left.username.includes('ivy'))

  // The email is free for a new start.
  await call('/auth/signup/start', { email: emailOf('ivy'), password: PASSWORD })
  assert.equal((await finish('ivy', codeFor(emailOf('ivy')))).status, 201)
  // help.ts finds what to remove by email: this row has another one now.
  await db.note.deleteMany({ where: { authorId: row.id } })
  await db.user.delete({ where: { id: row.id } })
})

test("who's on a wall, and its visits", async () => {
  const [kim, leo] = [await join('kim'), await join('leo')]
  const here = (cookie = '', body: object = {}, wall = 'kim') => call(`/walls/${nameOf(wall)}/here`, body, cookie)
  const say = (r: Awaited<ReturnType<typeof here>>) => [r.body.here, r.body.visits, r.body.today]
  const browser = { id: 'abcdefghijklmnop' }

  assert.deepEqual(say(await here(kim)), [1, 0, 0], "your own visit isn't counted")
  assert.deepEqual(say(await here(leo)), [2, 1, null], 'today is only for the owner')
  assert.deepEqual(say(await here(leo)), [2, 1, null], 'still the same visit')
  assert.equal((await here()).status, 400)
  assert.deepEqual(say(await here('', browser)), [3, 2, null])
  assert.deepEqual(say(await here(kim)), [3, 2, 2])

  await here(leo, { gone: true })
  assert.deepEqual(say(await here(kim)), [2, 2, 2])
  assert.deepEqual(say(await here(leo)), [3, 2, null], 'back soon: no new visit')

  await db.wall.updateMany({ where: { owner: { username: nameOf('kim') } }, data: { visitDay: '2020-01-01' } })
  assert.equal((await here(kim)).body.today, 0)
  await here('', { id: 'ponmlkjihgfedcba' })
  assert.deepEqual(say(await here(kim)), [4, 3, 1])

  await call('/wall', { private: true }, kim, { method: 'PATCH' })
  assert.deepEqual(say(await here('', { id: 'qqqqqqqqqqqqqqqq' })), [1, null, null], 'a friends-only wall says nothing')
  assert.equal((await here('', browser, 'nobody')).status, 404)
})

test('one address making up visitors stops counting', async () => {
  await join('max')
  for (let i = 0; i < 65; i++) await call(`/walls/${nameOf('max')}/here`, { id: `made-up-visitor-${i}` })
  assert.equal((await db.wall.findFirstOrThrow({ where: { owner: { username: nameOf('max') } } })).visits, 60)
})
