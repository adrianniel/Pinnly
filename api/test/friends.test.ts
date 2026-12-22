import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, db, join, nameOf } from './help.js'

/* Friends, requests, and finding people. */
const del = { method: 'DELETE' }
const ask = (n: string, cookie: string) => call(`/friends/${nameOf(n)}`, {}, cookie)
const accept = (n: string, cookie: string) => call(`/friends/${nameOf(n)}/accept`, {}, cookie)
const drop = (n: string, cookie: string) => call(`/friends/${nameOf(n)}`, undefined, cookie, del)
const names = (list: { username: string }[]) => list.map((p) => p.username)
const lists = async (cookie: string) => {
  const { body } = await call('/friends', undefined, cookie)
  return [names(body.friends), names(body.incoming), names(body.sent)]
}

test('ask, accept, unfriend', async () => {
  const [a, b] = [await join('a'), await join('b')]
  assert.deepEqual(names((await ask('b', a)).body.sent), [nameOf('b')])
  assert.equal((await ask('b', a)).status, 200, 'asking twice changes nothing')
  assert.deepEqual(await lists(b), [[], [nameOf('a')], []])
  assert.equal((await accept('b', a)).body.error, 'gone', "can't accept your own request")

  assert.deepEqual(names((await accept('a', b)).body.friends), [nameOf('a')])
  assert.deepEqual(await lists(a), [[nameOf('b')], [], []])
  assert.deepEqual(names((await drop('b', a)).body.friends), [])
  assert.deepEqual(await lists(b), [[], [], []])
})

test('decline, take back, and asks that cross', async () => {
  const [a, b] = [await join('c'), await join('d')]
  await ask('d', a)
  await drop('c', b)
  assert.deepEqual(await lists(a), [[], [], []])
  await ask('d', a)
  await drop('d', a)
  assert.equal((await accept('c', b)).body.error, 'gone', 'taken back')
  assert.deepEqual(await lists(b), [[], [], []], 'and nothing is asked instead')

  await Promise.all([ask('d', a), ask('c', b)])
  assert.deepEqual(await lists(a), [[nameOf('d')], [], []], 'both asked at once: friends')
  assert.equal(await db.friendship.count({ where: { requester: { username: { in: [nameOf('c'), nameOf('d')] } } } }), 1)
})

test('asking again and again is stopped', async () => {
  const a = await join('e')
  await join('f')
  for (let i = 0; i < 3; i++) {
    assert.equal((await ask('f', a)).status, 200)
    await drop('f', a)
  }
  assert.equal((await ask('f', a)).status, 429)
})

test('who may ask, and whom', async () => {
  const a = await join('g')
  assert.equal((await call('/friends')).status, 401)
  assert.equal((await ask('g', a)).body.error, 'self')
  assert.equal((await ask('nobody', a)).status, 404)
  await join('h')
  await db.user.update({ where: { username: nameOf('g') }, data: { status: 'SUSPENDED' } })
  assert.equal((await ask('h', a)).body.error, 'suspended')
  await db.user.update({ where: { username: nameOf('g') }, data: { status: 'ACTIVE' } })
  await ask('h', a)
  await db.user.update({ where: { username: nameOf('h') }, data: { status: 'BANNED' } })
  assert.deepEqual(await lists(a), [[], [], []], 'banned people are gone from the lists')
})

test('a friends-only wall opens for friends, and shuts again', async () => {
  const [a, b] = [await join('i'), await join('j')]
  await call('/wall', { private: true }, a, { method: 'PATCH' })
  await db.user.update({ where: { username: nameOf('i') }, data: { photoKey: `${'x'.repeat(32)}.png` } })
  const locked = async () => (await call(`/walls/${nameOf('i')}`, undefined, b)).body.wall.locked
  const asked = await ask('i', b)
  assert.equal(await locked(), true)
  assert.equal(asked.body.sent[0].photo, null, 'no photo yet')
  const friends = (await accept('j', a), await call('/friends', undefined, b)).body.friends
  assert.equal(await locked(), false)
  assert.ok(friends[0].photo)
  const note = { message: 'Hello, friend.', color: 'butter', sign: 'account', height: 150, tilt: 0, x: 400, y: 0 }
  assert.equal((await call(`/walls/${nameOf('i')}/notes`, note, b)).status, 201)
  await drop('j', a)
  assert.equal(await locked(), true)
  assert.equal((await call(`/walls/${nameOf('i')}/notes`, { ...note, x: -400 }, b)).body.error, 'friends')
})

test('finding people by username or name', async () => {
  const a = await join('k')
  const b = await join('l_m')
  await call('/wall', { name: 'Zyxa Quill', private: true }, b, { method: 'PATCH' })
  const find = async (q: string, cookie = a) => (await call(`/walls?q=${encodeURIComponent(q)}`, undefined, cookie)).body.walls
  assert.deepEqual(names(await find(`@${nameOf('l').toUpperCase()}`)), [nameOf('l_m')])
  assert.deepEqual(names(await find('xa quil')), [nameOf('l_m')])
  assert.deepEqual(names(await find('%%')), [])
  assert.deepEqual(names(await find(nameOf('l%'))), [])
  assert.deepEqual(names(await find(nameOf('k'))), [], 'not yourself')
  assert.deepEqual(await find('z'), [], 'one letter is too little')
  const [w] = await find('zyxa')
  assert.deepEqual([w.private, w.photo], [true, null])
  assert.ok(!JSON.stringify(w).includes('@'), 'no email')
  assert.equal((await call('/walls?q=zyxa')).status, 401)
})
