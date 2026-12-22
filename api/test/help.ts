import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, beforeEach } from 'node:test'

/*
 * The API running for a test file, on the local database. Everyone made here
 * has a @pinnly.test email and is removed again; nothing else is touched.
 */
const host = new URL(process.env.DATABASE_URL ?? 'mysql://missing').hostname
if (!['127.0.0.1', 'localhost'].includes(host) || process.env.NODE_ENV === 'production') throw new Error('These tests only run on a local database')
const uploads = mkdtempSync(path.join(tmpdir(), 'pinnly-test-'))
process.env.UPLOAD_DIR = uploads
// Its own site settings: test files run side by side, and yours stay as they are.
process.env.SITE_SETTINGS_ID = String(randomBytes(3).readUIntBE(0, 3) + 1000)
// Never the real payment provider, even with its key in .env.
delete process.env.PAYMONGO_SECRET_KEY

const { app } = await import('../src/app.js')
export const { db } = await import('../src/db.js')
const { resetLimits } = await import('../src/limit.js')
const { setSender } = await import('../src/mail.js')

const run = randomBytes(3).toString('hex')
export const emailOf = (n: string) => `${n}.${run}@pinnly.test`
export const nameOf = (n: string) => `t${run}${n}`.slice(0, 20)
export const PASSWORD = 'correct horse battery'
export const inbox: { to: string; subject: string }[] = []
let base = ''
let server: Server

before(async () => {
  setSender(async (m) => void inbox.push(m))
  server = await new Promise((r) => {
    const s = app.listen(0, '127.0.0.1', () => r(s))
  })
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
beforeEach(() => resetLimits())
after(async () => {
  const email = { endsWith: `.${run}@pinnly.test` }
  await db.adminLog.deleteMany({ where: { admin: { email } } })
  await db.feedback.deleteMany({ where: { user: { email } } })
  await db.siteSettings.deleteMany({ where: { id: Number(process.env.SITE_SETTINGS_ID) } })
  await db.note.deleteMany({ where: { author: { email } } })
  await db.purchase.deleteMany({ where: { user: { email } } })
  await db.emailCode.deleteMany({ where: { email } })
  await db.user.deleteMany({ where: { email } })
  server.close()
  await db.$disconnect()
  rmSync(uploads, { recursive: true, force: true })
})

export type Answer = { status: number; body: any; cookie: string; raw: string }
/** Ask the API: GET, or POST when there's a body, unless told otherwise. */
export async function call(url: string, body?: unknown, cookie = '', { method, ...headers }: Record<string, string> = {}): Promise<Answer> {
  const bytes = Buffer.isBuffer(body)
  const res = await fetch(base + url, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { ...(body && !bytes ? { 'content-type': 'application/json' } : {}), cookie, ...headers },
    body: bytes ? new Uint8Array(body) : body ? JSON.stringify(body) : undefined,
  })
  const raw = res.headers.get('set-cookie') ?? ''
  const type = res.headers.get('content-type') ?? ''
  return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()), raw, cookie: raw.split(';')[0] }
}
export const codeFor = (email: string) => inbox.findLast((m) => m.to === email && /^\d{6} /.test(m.subject))!.subject.slice(0, 6)

/** Ask for a sign-up code, and read it. */
export async function start(n: string) {
  await call('/auth/signup/start', { email: emailOf(n), password: PASSWORD })
  return codeFor(emailOf(n))
}
export const finish = (n: string, code: string, extra = {}) =>
  call('/auth/signup/complete', { email: emailOf(n), password: PASSWORD, code, name: 'Test Person', username: nameOf(n), terms: '2026-12', agree: true, age: true, ...extra })
/** Someone new, signed in: their cookie. */
export const join = async (n: string) => (await finish(n, await start(n))).cookie
