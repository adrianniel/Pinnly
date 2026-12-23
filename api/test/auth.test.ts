import assert from 'node:assert/strict'
import { test } from 'node:test'
import { call as ask, codeFor, db, emailOf, finish, inbox, nameOf, PASSWORD, start } from './help.js'

/* Signing up, in and out. */
const call: typeof ask = (path, ...rest) => ask(`/auth${path}`, ...rest)
const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000')

test('sign up, stay signed in, log out, log in by email or username', async () => {
  const code = await start('a')
  assert.equal((await call('/signup/verify', { email: emailOf('a'), code })).status, 200)
  const made = await finish('a', code)
  assert.equal(made.status, 201)
  assert.deepEqual(made.body.user, { name: 'Test Person', username: nameOf('a'), email: emailOf('a'), photo: null })
  assert.match(made.raw, /HttpOnly/i)
  assert.match(made.raw, /SameSite=Lax/i)

  const row = await db.user.findUniqueOrThrow({ where: { email: emailOf('a') }, include: { wall: true, sessions: true } })
  assert.ok(row.wall)
  assert.ok(row.passwordHash!.startsWith('scrypt$') && row.passwordHash!.length <= 100)
  assert.ok(!made.cookie.includes(row.sessions[0].tokenHash))

  assert.equal((await call('/me', undefined, made.cookie)).body.user.username, nameOf('a'))
  await call('/logout', {}, made.cookie)
  assert.equal((await call('/me', undefined, made.cookie)).body.user, null)

  for (const login of [emailOf('a').toUpperCase(), `@${nameOf('a')}`]) assert.equal((await call('/login', { login, password: PASSWORD })).status, 200)
  const no = await call('/login', { login: nameOf('a'), password: 'wrong password' })
  const nobody = await call('/login', { login: 'nobody.here', password: 'wrong password' })
  assert.equal(no.status, 401)
  assert.deepEqual(no.body, nobody.body)
})

test('a code works once, and stops after five wrong tries', async () => {
  const code = await start('b')
  for (let i = 0; i < 5; i++) assert.equal((await call('/signup/verify', { email: emailOf('b'), code: wrongFor(code) })).body.error, 'code')
  assert.equal((await call('/signup/verify', { email: emailOf('b'), code })).status, 400)

  const fresh = await start('b')
  assert.equal((await finish('b', fresh)).status, 201)
  assert.equal((await finish('b', fresh, { username: nameOf('b2') })).status, 400)
})

test('two people racing for a username: one gets it, the other can try again', async () => {
  const [c, d] = [await start('c'), await start('d')]
  const username = nameOf('race')
  const both = await Promise.all([finish('c', c, { username }), finish('d', d, { username })])
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409])
  const lost = both[0].status === 409 ? (['c', c] as const) : (['d', d] as const)
  assert.equal((await finish(lost[0], lost[1])).status, 201)
})

test('an email with an account is told by email only', async () => {
  const code = await start('e')
  await finish('e', code)
  const again = await call('/signup/start', { email: emailOf('e'), password: PASSWORD })
  const unknown = await call('/signup/start', { email: emailOf('f'), password: PASSWORD })
  assert.deepEqual([again.status, again.body], [unknown.status, unknown.body])
  assert.match(inbox.findLast((m) => m.to === emailOf('e'))!.subject, /already have/)
  assert.equal((await call('/password/forgot', { email: emailOf('nobody') })).status, 200)
})

test('a new password signs out everywhere else', async () => {
  const old = await finish('g', await start('g'))
  await call('/password/forgot', { email: emailOf('g') })
  const code = codeFor(emailOf('g'))
  const reset = await call('/password/reset', { email: emailOf('g'), code, password: 'a brand new one' })
  assert.equal(reset.status, 200)
  assert.equal((await call('/me', undefined, old.cookie)).body.user, null)
  assert.equal((await call('/me', undefined, reset.cookie)).body.user.username, nameOf('g'))
  assert.equal((await call('/login', { login: emailOf('g'), password: PASSWORD })).status, 401)
})

test("a late request with an old cookie doesn't clear the new one", async () => {
  const old = await finish('i', await start('i'))
  await call('/login', { login: emailOf('i'), password: PASSWORD }, old.cookie)
  const late = await call('/me', undefined, old.cookie)
  assert.deepEqual([late.body.user, late.raw], [null, ''])
})

test('refuses what it should', async () => {
  const code = await start('h')
  assert.equal((await finish('h', code, { username: 'admin' })).status, 409)
  assert.equal((await finish('h', code, { age: false })).status, 400)
  assert.equal((await finish('h', code, { username: 'no spaces' })).status, 400)
  assert.equal((await call('/signup/start', { email: 'nope', password: PASSWORD })).status, 400)
  assert.equal((await call('/signup/start', { email: emailOf('h'), password: 'short' })).status, 400)
  assert.equal((await call('/logout', {}, '', { origin: 'https://evil.example' })).status, 403)
  assert.equal((await call('/username/admin')).body.free, false)

  const banned = await finish('h', code)
  await db.user.update({ where: { email: emailOf('h') }, data: { status: 'BANNED' } })
  assert.equal((await call('/me', undefined, banned.cookie)).body.user, null)
  assert.equal((await call('/login', { login: emailOf('h'), password: PASSWORD })).status, 403)
})

test('slows down guessing', async () => {
  const tries = []
  for (let i = 0; i < 11; i++) tries.push((await call('/login', { login: 'nobody.here', password: 'wrong password' })).status)
  assert.equal(tries.at(-1), 429)
})

test('many people asking for a code at once all get one', async () => {
  const { newCode } = await import('../src/auth/codes.js')
  const codes = await Promise.all(Array.from({ length: 40 }, (_, i) => newCode(emailOf(`crowd${i}`), 'VERIFY_EMAIL')))
  assert.equal(codes.length, 40)
})
