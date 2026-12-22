import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'

/*
 * Signing up, in and out, against the local database. Everything made here
 * has a @pinnly.test email and is removed again; nothing else is touched.
 */
const host = new URL(process.env.DATABASE_URL ?? 'mysql://missing').hostname
if (!['127.0.0.1', 'localhost'].includes(host) || process.env.NODE_ENV === 'production') throw new Error('These tests only run on a local database')

const { app } = await import('../src/app.js')
const { db } = await import('../src/db.js')
const { resetLimits } = await import('../src/limit.js')
const { setSender } = await import('../src/mail.js')

const run = randomBytes(3).toString('hex')
const emailOf = (n: string) => `${n}.${run}@pinnly.test`
const nameOf = (n: string) => `t${run}${n}`.slice(0, 20)
const PASSWORD = 'correct horse battery'

const inbox: { to: string; subject: string }[] = []
let base = ''
let server: Server

const wipe = async () => {
  const mine = { email: { endsWith: `.${run}@pinnly.test` } }
  await db.emailCode.deleteMany({ where: mine })
  await db.user.deleteMany({ where: mine })
}

before(async () => {
  setSender(async (m) => void inbox.push(m))
  server = await new Promise((r) => {
    const s = app.listen(0, '127.0.0.1', () => r(s))
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth`
})
beforeEach(() => resetLimits())
after(async () => {
  await wipe()
  server.close()
  await db.$disconnect()
})

type Answer = { status: number; body: any; cookie: string; raw: string }
async function call(path: string, body?: unknown, cookie = '', headers: Record<string, string> = {}): Promise<Answer> {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie, ...headers },
    body: body ? JSON.stringify(body) : undefined,
  })
  const raw = res.headers.get('set-cookie') ?? ''
  return { status: res.status, body: await res.json(), raw, cookie: raw.split(';')[0] }
}
const codeFor = (email: string) => inbox.findLast((m) => m.to === email && /^\d{6} /.test(m.subject))!.subject.slice(0, 6)
const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000')

async function start(n: string) {
  await call('/signup/start', { email: emailOf(n), password: PASSWORD })
  return codeFor(emailOf(n))
}
const finish = (n: string, code: string, extra = {}) =>
  call('/signup/complete', { email: emailOf(n), password: PASSWORD, code, name: 'Test Person', username: nameOf(n), terms: '2026-12', agree: true, age: true, ...extra })

test('sign up, stay signed in, log out, log in by email or username', async () => {
  const code = await start('a')
  assert.equal((await call('/signup/verify', { email: emailOf('a'), code })).status, 200)
  const made = await finish('a', code)
  assert.equal(made.status, 201)
  assert.deepEqual(made.body.user, { name: 'Test Person', username: nameOf('a'), email: emailOf('a'), hasPhoto: false })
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
