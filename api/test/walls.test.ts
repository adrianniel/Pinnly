import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, db, join, nameOf } from './help.js'

/* Walls, photos and notes. */
const at = (n: string) => `/walls/${nameOf(n)}`
const draft = { message: 'You always save me a seat.', color: 'butter', sign: 'account', height: 150, tilt: 1.5 }
const pin = (wall: string, cookie: string, extra = {}) => call(`${at(wall)}/notes`, { ...draft, x: 400, y: 0, ...extra }, cookie)
const extend = (n: string) => db.wall.updateMany({ where: { owner: { username: nameOf(n) } }, data: { extensions: 1 } })
const patch = { method: 'PATCH' }
const put = { method: 'PUT' }
const del = { method: 'DELETE' }

test('a new wall, and what its owner changes, is kept', async () => {
  const a = await join('a')
  const fresh = await call('/wall', undefined, a)
  assert.deepEqual(fresh.body.notes, [])
  assert.deepEqual(fresh.body.wall.topics, ['Personality', 'Messages', 'Confessions', 'Memories', 'Thank you'])
  assert.equal(fresh.body.wall.plan, 'free')

  assert.equal((await call('/wall', { bio: '  Coffee &  naps ☕ ', closed: true, name: 'New Name' }, a, patch)).status, 200)
  const now = (await call('/wall', undefined, a)).body.wall
  assert.deepEqual([now.bio, now.closed, now.private, now.name], ['Coffee & naps ☕', true, false, 'New Name'])

  assert.equal((await call('/wall', { bio: 'x'.repeat(161) }, a, patch)).status, 400)
  assert.equal((await call('/wall', { closed: 'yes' }, a, patch)).status, 400)
  assert.equal((await call('/wall')).status, 401)
  assert.equal((await call('/walls/nobody.here')).status, 404)
})

test('notes are pinned, seen by others, and never overlap', async () => {
  const [a, b, c] = [await join('own'), await join('pin'), await join('see')]
  assert.equal((await pin('own', b)).status, 201)
  assert.equal((await pin('own', c, { x: 450, y: 60 })).body.error, 'overlap')
  assert.equal((await pin('own', c, { x: 0, y: 0 })).body.error, 'overlap', 'on the photo')
  assert.equal((await pin('own', c, { x: 560 })).body.error, 'outside')
  assert.equal((await pin('own', c, { x: -400, height: 10 })).status, 400, 'smaller than its words')
  assert.equal((await pin('own', c, { x: 'no' })).status, 400)
  assert.equal((await pin('own', a, { x: -400 })).status, 400, 'their own wall')
  assert.equal((await pin('own', '')).status, 401)

  // Two at once for one spot: only one gets it.
  const race = await Promise.all([pin('own', b, { x: -400 }), pin('own', c, { x: -390 })])
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409])

  const seen = (await call(at('own'))).body.notes
  assert.equal(seen.length, 2)
  assert.deepEqual([seen[0].from, seen[0].mine, seen[0].x], [nameOf('pin'), false, 400])
  assert.equal((await call(at('own'), undefined, b)).body.notes[0].mine, true)
  assert.equal((await call('/wall/pinned', undefined, b)).body.notes.at(-1).wall, nameOf('own'))
})

test('who sent an anonymous note, or signed another name, is never told', async () => {
  const [a, b] = [await join('oa'), await join('secret')]
  await pin('oa', b, { sign: 'anonymous', hint: 'we met at the fair' })
  await pin('oa', b, { sign: 'name', name: 'your seatmate', x: -400 })
  for (const extended of [false, true]) {
    if (extended) await extend('oa')
    for (const view of [await call('/wall', undefined, a), await call(at('oa'))]) {
      assert.ok(!JSON.stringify(view.body).includes(nameOf('secret')))
      assert.deepEqual([view.body.notes[0].from, view.body.notes[0].name, view.body.notes[1].name], [null, undefined, 'your seatmate'])
    }
    // The hint is Wall+'s, and only the owner's.
    const own = (await call('/wall', undefined, a)).body.notes[0]
    assert.deepEqual([own.hasHint, own.hint], [true, extended ? 'we met at the fair' : undefined])
    const other = (await call(at('oa'))).body.notes[0]
    assert.deepEqual([other.hasHint, other.hint], [false, undefined])
  }
})

test('friends-only and closed walls', async () => {
  const [a, b] = [await join('pa'), await join('pb')]
  await pin('pa', b)
  await call('/wall', { private: true, bio: 'secret bio' }, a, patch)
  const out = (await call(at('pa'), undefined, b)).body
  assert.deepEqual([out.wall.locked, out.wall.bio, out.notes], [true, '', []])
  assert.equal((await pin('pa', b, { x: -400 })).body.error, 'friends')
  const id = async (n: string) => (await db.user.findUniqueOrThrow({ where: { username: nameOf(n) } })).id
  await db.friendship.create({ data: { requesterId: await id('pb'), addresseeId: await id('pa'), status: 'ACCEPTED' } })
  assert.equal((await call(at('pa'), undefined, b)).body.notes.length, 1)
  assert.equal((await pin('pa', b, { x: -400 })).status, 201)
  await call('/wall', { closed: true }, a, patch)
  assert.equal((await pin('pa', b, { y: 300 })).body.error, 'closed')
})

test('moving notes and the photo: all of it, or none', async () => {
  const [a, b] = [await join('ma'), await join('mb')]
  const first = (await pin('ma', b)).body.id
  const second = (await pin('ma', b, { x: -400 })).body.id
  const move = (body: object, cookie = a) => call('/wall/layout', body, cookie, put)
  assert.equal((await move({ notes: [{ id: first, x: -390, y: 10 }] })).body.error, 'overlap')
  assert.equal((await move({ photo: { x: 380, y: 0 } })).body.error, 'overlap')
  assert.equal((await move({ photo: { x: 590, y: 0 } })).body.error, 'outside')
  const ok = await move({ photo: { x: 380, y: 0 }, notes: [{ id: first, x: 0, y: 200 }] })
  assert.equal(ok.status, 200)
  assert.deepEqual([ok.body.wall.photoAt, ok.body.notes[0].x], [{ x: 380, y: 0 }, 0])
  assert.equal((await move({ notes: [{ id: second, x: 0, y: -300 }] }, b)).status, 409, "someone else's note")
})

test('five deletes on a free wall, any number on Wall+', async () => {
  const [a, b] = [await join('da'), await join('db')]
  const spots = [[-400, -400], [-400, -200], [-400, 0], [-400, 200], [-400, 400], [400, 0]]
  const ids: string[] = []
  for (const [x, y] of spots) ids.push((await pin('da', b, { x, y })).body.id)
  assert.equal((await call(`/wall/notes/${ids[0]}`, undefined, b, del)).status, 404, 'only the owner')
  for (const id of ids.slice(0, 5)) assert.equal((await call(`/wall/notes/${id}`, undefined, a, del)).status, 200)
  assert.equal((await call(`/wall/notes/${ids[5]}`, undefined, a, del)).body.error, 'plus')
  await extend('da')
  assert.deepEqual((await call(`/wall/notes/${ids[5]}`, undefined, a, del)).body.notes, [])
  assert.equal(await db.note.count({ where: { id: { in: ids } } }), 6, 'kept, hidden')
})

test('reactions and topics come with Wall+', async () => {
  const [a, b] = [await join('ra'), await join('rb')]
  const id = (await pin('ra', b)).body.id
  const change = (body: object) => call(`/wall/notes/${id}`, body, a, patch)
  assert.equal((await change({ reaction: '🫶' })).body.error, 'plus')
  assert.equal((await call('/wall/topics', { name: 'Inside jokes' }, a)).body.error, 'plus')
  await extend('ra')
  assert.equal((await change({ reaction: '🫶' })).body.notes[0].reaction, '🫶')
  assert.equal((await change({ reaction: '❤️' })).body.notes[0].reaction, '❤️')
  assert.equal((await change({ reaction: '💀' })).status, 400)
  assert.equal((await change({ reaction: null })).body.notes[0].reaction, undefined)
  assert.equal((await call('/wall/topics', { name: 'Inside jokes' }, a)).body.wall.topics.at(-1), 'Inside jokes')
  assert.equal((await call('/wall/topics', { name: 'inside JOKES' }, a)).status, 409)
  assert.equal((await change({ topic: 'Inside jokes' })).body.notes[0].topic, 'Inside jokes')
  assert.equal((await call('/wall/topics/memories', undefined, a, del)).status, 400)
  const after = await call('/wall/topics/Inside%20jokes', undefined, a, del)
  assert.deepEqual([after.body.wall.topics.length, after.body.notes[0].topic], [5, undefined])
})

test('photos: kept, replaced, and only real pictures', async () => {
  const a = await join('ph')
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3_000_000, 7)])
  const send = (body: Buffer, type = 'image/jpeg') => call('/wall/photo', body, a, { ...put, 'content-type': type })
  const one = (await send(jpeg)).body.photo
  assert.deepEqual((await call(one)).body, jpeg)
  assert.equal((await call('/auth/me', undefined, a)).body.user.photo, one)
  const two = (await send(jpeg)).body.photo
  assert.equal((await call(one)).status, 404)
  assert.equal((await call(two)).status, 200)
  assert.equal((await send(Buffer.from('<svg onload=alert(1)></svg>'.repeat(3)))).status, 400)
  assert.equal((await send(Buffer.concat([jpeg, Buffer.alloc(14_000_000)]))).status, 413)
  assert.equal((await call('/photos/..%2F..%2F.env')).status, 404)
})
