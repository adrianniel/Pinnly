import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call, db, join, nameOf } from './help.js'

/* Reporting a note to the team. */
const pin = async (wall: string, cookie: string, extra = {}) =>
  (await call(`/walls/${nameOf(wall)}/notes`, { message: 'Hello there', color: 'paper', sign: 'anonymous', x: 400, y: 0, height: 120, ...extra }, cookie)).body.id as string
const report = (wall: string, id: string, cookie: string, body: object = { reason: 'hurtful' }) => call(`/walls/${nameOf(wall)}/notes/${id}/report`, body, cookie)
const kept = (noteId: string) => db.report.findMany({ where: { noteId }, include: { reporter: { select: { username: true } } }, orderBy: { createdAt: 'asc' } })

test('a visitor and the owner report a note; its author hears nothing', async () => {
  const [a, b, c] = [await join('a'), await join('b'), await join('c')]
  const id = await pin('a', b)
  const sent = await report('a', id, c, { reason: 'private', details: '  My number is in it  ' })
  assert.deepEqual([sent.status, sent.body], [201, { ok: true }], 'nothing about who pinned it')
  assert.equal((await report('a', id, a)).status, 201)
  assert.deepEqual(
    (await kept(id)).map((r) => [r.reporter?.username, r.reason, r.details, r.status]),
    [[nameOf('c'), 'PRIVATE_INFO', 'My number is in it', 'OPEN'], [nameOf('a'), 'HURTFUL', null, 'OPEN']],
  )
  const seen = await call(`/walls/${nameOf('a')}`, undefined, b)
  assert.equal(seen.body.notes.length, 1, 'still up until the team decides')
  assert.doesNotMatch(JSON.stringify(seen.body), /report/i)
})

test('one report per person per note', async () => {
  const [, b, c] = [await join('d'), await join('e'), await join('f')]
  const id = await pin('d', b)
  const both = await Promise.all([1, 2, 3, 4].map(() => report('d', id, c)))
  assert.deepEqual(both.map((r) => r.status), [201, 201, 201, 201])
  await report('d', id, c, { reason: 'other', details: 'It is about my sister' })
  assert.deepEqual((await kept(id)).map((r) => [r.reason, r.details]), [['OTHER', 'It is about my sister']])

  await db.report.updateMany({ where: { noteId: id }, data: { status: 'DISMISSED' } })
  assert.equal((await report('d', id, c)).body.error, 'reported')
  assert.deepEqual((await kept(id)).map((r) => [r.reason, r.status]), [['OTHER', 'DISMISSED']], 'what the team decided stays')
})

test('what can be reported, and by whom', async () => {
  const [a, b, c] = [await join('g'), await join('h'), await join('i')]
  const id = await pin('g', b)
  assert.equal((await report('g', id, '')).status, 401)
  assert.equal((await report('g', id, b)).body.error, 'own')
  assert.equal((await report('g', id, c, { reason: 'boring' })).body.error, 'reason')
  assert.equal((await report('g', id, c, { reason: 'toString' })).body.error, 'reason')
  assert.equal((await report('g', id, c, { reason: 'other', details: ' ' })).body.error, 'details')
  assert.equal((await report('g', id, c, { reason: 'spam', details: 'x'.repeat(501) })).body.error, 'details')
  assert.equal((await report('h', id, c)).status, 404, 'not on that wall')

  await call('/wall', { private: true }, a, { method: 'PATCH' })
  assert.equal((await report('g', id, c)).body.error, 'friends')
  await call('/wall', { private: false }, a, { method: 'PATCH' })
  await call(`/wall/notes/${id}`, undefined, a, { method: 'DELETE' })
  assert.equal((await report('g', id, c)).body.error, 'note', 'taken down already')
  assert.equal((await kept(id)).length, 0)
})

test('a report stays when its note is taken down', async () => {
  const [a, b] = [await join('j'), await join('k')]
  const id = await pin('j', b)
  await report('j', id, a)
  await call(`/wall/notes/${id}`, undefined, a, { method: 'DELETE' })
  assert.equal((await kept(id)).length, 1)
})
