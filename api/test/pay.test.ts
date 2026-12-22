import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { call, db, emailOf, inbox, join, nameOf, PASSWORD } from './help.js'

const { makeAdmin } = await import('../src/admin/account.js')
const { codeAt, stepAt } = await import('../src/admin/totp.js')
const { paymongo, setTill } = await import('../src/pay/till.js')

/* Paying: extensions, Reveals, friends' rewards and refunds, on the pretend till, then on a stand-in for PayMongo. */
const wallOf = async (cookie: string) => (await call('/wall', undefined, cookie)).body
const buy = (cookie: string, body: object) => call('/pay/checkout', body, cookie)
const idIn = (url: string) => new URL(url).searchParams.get('id')!
const check = (cookie: string, id: string) => call(`/pay/${id}/check`, {}, cookie)
const payFor = async (cookie: string, body: object) => {
  const id = idIn((await buy(cookie, body)).body.url)
  assert.equal((await call(`/pay/test/${id}`, { method: 'gcash' }, cookie)).status, 200)
  return id
}
const pin = (cookie: string, x: number, y: number, extra = {}) => call(`/walls/${nameOf('ana')}/notes`, { message: 'Hello there', color: 'paper', sign: 'anonymous', x, y, height: 110, ...extra }, cookie)
const refund = (id: string, body: object) => call(`/admin/income/${id}/refund`, body, team)
const receipts = (n: string) => inbox.filter((m) => m.to === emailOf(n) && m.subject.includes('receipt')).length

let team = ''
let ana = ''
let ben = ''
test('set up', async () => {
  const secret = await makeAdmin(emailOf('boss'), PASSWORD, nameOf('boss'))
  team = (await call('/auth/login', { login: nameOf('boss'), password: PASSWORD })).cookie
  assert.equal((await call('/admin/code', { code: codeAt(secret, stepAt(Date.now())) }, team)).status, 200)
  ana = await join('ana')
  ben = await join('ben')
  await wallOf(ana)
  await wallOf(ben)
})

test('an extension: only once paid, once, on the side picked', async () => {
  assert.equal((await buy('', { what: 'extension', side: 'right' })).status, 401)
  assert.equal((await buy(ana, { what: 'extension', side: 'middle' })).status, 400)
  assert.equal((await buy(ana, { what: 'extension', side: 'toString' })).status, 400)
  assert.equal((await pin(ben, 900, 0)).body.error, 'outside')
  const [a, b] = await Promise.all([buy(ana, { what: 'extension', side: 'right' }), buy(ana, { what: 'extension', side: 'right' })])
  assert.equal(a.body.url, b.body.url, 'asked twice, one payment')
  const id = idIn(a.body.url)
  assert.equal((await check(ana, id)).body.payment.status, 'pending', 'saying so is not paying')
  assert.equal((await wallOf(ana)).wall.plan, 'free')
  assert.equal((await check(ben, id)).status, 404, "someone else's")
  assert.equal((await call(`/pay/test/${id}`, {}, ben)).status, 404)
  assert.equal((await call(`/pay/test/${id}`, {}, ana)).status, 200)
  const all = await Promise.all([1, 2, 3, 4].map(() => check(ana, id)))
  assert.ok(all.every((x) => x.body.payment.status === 'paid' && x.body.payment.given))
  const { wall } = await wallOf(ana)
  assert.deepEqual([wall.plan, wall.extensions], ['plus', ['right']])
  assert.equal(receipts('ana'), 1)
  assert.deepEqual((await call(`/walls/${nameOf('ana')}`)).body.wall.extensions, ['right'])
  assert.equal((await pin(ben, 1000, 0)).status, 201, 'room on the new square')
  assert.equal((await pin(ben, 600, 200)).status, 201, 'and across where they meet')
  assert.equal((await pin(ben, 1000, 700)).body.error, 'outside', 'not round the corner')
  assert.equal((await pin(ben, 1790, 200)).body.error, 'outside')
  assert.equal((await call('/pay', undefined, ana)).body.payments.length, 1)
})

test('paid, but the way back was missed: asked again, it is found', async () => {
  const id = await payFor(ana, { what: 'extension', side: 'top' })
  assert.equal((await buy(ana, { what: 'extension', side: 'top' })).body.paid, id)
  assert.deepEqual((await wallOf(ana)).wall.extensions, ['right', 'top'])
})

test('a new price: the old page is shut', async () => {
  const old = idIn((await buy(ana, { what: 'extension', side: 'left' })).body.url)
  await call('/admin/settings', { what: 'prices', value: { extensionPrice: 59, revealPrice: 99 }, why: 'x' }, team)
  const now = idIn((await buy(ana, { what: 'extension', side: 'left' })).body.url)
  assert.notEqual(now, old)
  assert.equal((await db.purchase.findUniqueOrThrow({ where: { id: old } })).status, 'FAILED')
  assert.equal((await db.purchase.findUniqueOrThrow({ where: { id: now } })).amountCentavos, 5900)
})

test('a Reveal: who pinned it, told only to the owner', async () => {
  const a = (await pin(ben, 400, 0)).body.id
  const named = (await pin(ben, 400, 200, { sign: 'account' })).body.id
  const note = async (cookie: string, id = a) => (cookie === ana ? await wallOf(ana) : (await call(`/walls/${nameOf('ana')}`, undefined, cookie)).body).notes.find((n: any) => n.id === id)
  assert.ok(!JSON.stringify(await note(ana)).includes(nameOf('ben')))
  assert.equal((await buy(ana, { what: 'reveal', note: named })).body.error, 'named')
  assert.equal((await buy(ben, { what: 'reveal', note: a })).status, 404, "not their wall's note")
  const id = await payFor(ana, { what: 'reveal', note: a })
  assert.equal((await note(ana)).revealed, undefined)
  await check(ana, id)
  assert.equal((await note(ana)).revealed.username, nameOf('ben'))
  assert.equal((await note(ana)).from, null, 'it still reads anonymous')
  for (const c of [ben, '']) assert.equal((await note(c)).revealed, undefined)
  assert.equal((await buy(ana, { what: 'reveal', note: a })).body.error, 'revealed')
  assert.equal((await refund(id, { why: 'Asked' })).status, 200)
  assert.equal((await note(ana)).revealed, undefined)
})

test("paid for something that's gone: the team hears of it, and can refund", async () => {
  const a = (await pin(ben, -400, 0)).body.id
  const id = await payFor(ana, { what: 'reveal', note: a })
  await call(`/wall/notes/${a}`, undefined, ana, { method: 'DELETE' })
  assert.deepEqual([(await check(ana, id)).body.payment.status, (await check(ana, id)).body.payment.given], ['paid', false])
  assert.ok((await call('/admin/overview', undefined, team)).body.counts.payments >= 1)
  const row = async () => (await call('/admin/income', undefined, team)).body.payments.find((p: any) => p.id === id)
  assert.match((await row()).trouble, /Refund it/)
  assert.equal((await refund(id, { why: 'Note was gone' })).status, 200)
  assert.deepEqual([(await row()).status, (await row()).trouble], ['refunded', null])
})

test('friends bring a free one, once each', async () => {
  assert.equal((await call('/pay/reward', { what: 'extension', side: 'bottom' }, ana)).body.error, 'friends')
  await call('/admin/settings', { what: 'rewards', value: { extensionReward: 1, revealReward: 2 }, why: 'x' }, team)
  await call(`/friends/${nameOf('ben')}`, {}, ana)
  assert.equal((await call('/pay/reward', { what: 'extension', side: 'bottom' }, ana)).body.error, 'friends', 'only asked')
  await call(`/friends/${nameOf('ana')}/accept`, {}, ben)
  const got = await Promise.all([1, 2, 3].map(() => call('/pay/reward', { what: 'extension', side: 'bottom' }, ana)))
  assert.deepEqual(got.map((g) => g.status).sort(), [200, 409, 409])
  const { wall } = await wallOf(ana)
  assert.deepEqual([wall.extensions, wall.claimed], [['right', 'top', 'bottom'], ['extension']])
  assert.equal((await call('/pay/reward', { what: 'reveal', note: 'x' }, ana)).status, 404)
  const free = got.find((g) => g.status === 200)!.body.payment.id
  assert.ok(!(await call('/admin/income', undefined, team)).body.payments.some((p: any) => p.id === free), "it isn't income")
  assert.equal((await refund(free, { why: 'x' })).body.error, 'free')
})

test('refunds: only the team, once, and not from under notes', async () => {
  const right = await db.purchase.findFirstOrThrow({ where: { side: 'RIGHT', user: { email: emailOf('ana') } } })
  assert.equal((await call(`/admin/income/${right.id}/refund`, { why: 'x' }, ana)).status, 401)
  assert.equal((await refund(right.id, {})).status, 400)
  assert.equal((await refund(right.id, { why: 'x' })).body.error, 'in_use')
  assert.equal((await db.purchase.findUniqueOrThrow({ where: { id: right.id } })).status, 'PAID')
  assert.equal((await refund(right.id, { why: 'x', keep: true })).status, 200)
  assert.deepEqual((await wallOf(ana)).wall.extensions, ['right', 'top', 'bottom'])
  const top = await db.purchase.findFirstOrThrow({ where: { side: 'TOP', user: { email: emailOf('ana') } } })
  const twice = await Promise.all([refund(top.id, { why: 'Changed their mind' }), refund(top.id, { why: 'Changed their mind' })])
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409])
  assert.deepEqual((await wallOf(ana)).wall.extensions, ['right', 'bottom'])
  assert.equal((await db.wall.findFirstOrThrow({ where: { owner: { email: emailOf('ana') } } })).extensions, 2)
})

/* ------------------------------------------------------------ PayMongo */

const asked: { url: string; auth?: string; once?: string; body: any }[] = []
const sessions = new Map<string, any[]>()
let refunds: 'yes' | 'no' = 'yes'
const readAll = async (req: IncomingMessage) => {
  let s = ''
  for await (const c of req) s += c
  return s ? JSON.parse(s) : undefined
}
const standIn = createServer(async (req, res) => {
  const body = await readAll(req)
  const url = req.url!
  asked.push({ url, auth: req.headers.authorization, once: req.headers['idempotency-key'] as string, body })
  const say = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data))
  if (url === '/checkout_sessions') {
    const id = `cs_${body.data.attributes.reference_number}`
    sessions.set(id, [])
    return say(200, { data: { id, attributes: { checkout_url: `https://checkout.paymongo.com/${id}` } } })
  }
  if (url === '/refunds') return refunds === 'yes' ? say(200, { data: { id: `ref_${body.data.attributes.payment_id}`, attributes: { status: 'pending' } } }) : say(400, { errors: [{ code: 'payment_not_refundable', detail: 'Too late.' }] })
  const id = url.split('/')[2]
  say(200, { data: { id, attributes: { payments: sessions.get(id) } } })
})
after(() => standIn.close())

const SECRET = 'whsk_test'
const hook = (body: object, secret = SECRET) => {
  const raw = Buffer.from(JSON.stringify(body))
  const t = Math.floor(Date.now() / 1000)
  const te = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')
  return call('/pay/webhook', raw, '', { method: 'POST', 'content-type': 'application/json', 'paymongo-signature': `t=${t},te=${te},li=` })
}
const paidEvent = (cs: string) => ({ data: { id: 'evt_1', attributes: { type: 'checkout_session.payment.paid', data: { id: cs } } } })

test('through PayMongo: its page, its webhook, its refunds', async () => {
  await new Promise<void>((r) => standIn.listen(0, '127.0.0.1', r))
  setTill(paymongo('sk_test_x', `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`))
  const { url } = (await buy(ana, { what: 'extension', side: 'left' })).body
  const first = asked.find((a) => a.url === '/checkout_sessions')!
  const sent = first.body.data.attributes
  assert.equal(first.auth, `Basic ${Buffer.from('sk_test_x:').toString('base64')}`)
  assert.deepEqual([sent.line_items[0].amount, sent.line_items[0].currency, first.once], [5900, 'PHP', sent.reference_number])
  assert.match(sent.success_url, /\/wall\?pay=/)
  assert.ok(!JSON.stringify(first.body).includes('pinnly.test'), 'their email stays with us')
  const id = sent.reference_number
  const cs = url.split('/').pop()

  assert.equal((await hook(paidEvent(cs))).status, 401, 'no secret set')
  process.env.PAYMONGO_WEBHOOK_SECRET = SECRET
  assert.equal((await hook(paidEvent(cs), 'other')).status, 401)
  assert.equal((await hook(paidEvent(cs))).status, 200)
  assert.equal((await db.purchase.findUniqueOrThrow({ where: { id } })).status, 'PENDING', 'PayMongo itself says nothing was paid')

  sessions.set(cs, [{ id: 'pay_f', attributes: { status: 'failed', amount: 5900 } }, { id: `pay_${id}`, attributes: { status: 'paid', amount: 5900, paid_at: 1798000000, source: { type: 'gcash' } } }])
  assert.deepEqual((await Promise.all([hook(paidEvent(cs)), hook(paidEvent(cs))])).map((r) => r.status), [200, 200])
  const p = await db.purchase.findUniqueOrThrow({ where: { id } })
  assert.deepEqual([p.status, p.method, p.paymentRef, p.provider], ['PAID', 'gcash', `pay_${id}`, 'PayMongo test'])
  assert.deepEqual((await wallOf(ana)).wall.extensions, ['right', 'bottom', 'left'])

  refunds = 'no'
  const no = await refund(id, { why: 'x' })
  assert.equal(no.status, 502)
  assert.match(no.body.message, /Too late/)
  assert.deepEqual((await wallOf(ana)).wall.extensions.sort(), ['bottom', 'left', 'right'], 'nothing lost')
  assert.equal((await db.purchase.findUniqueOrThrow({ where: { id } })).status, 'PAID')
  refunds = 'yes'
  assert.equal((await refund(id, { why: 'x', keep: true })).status, 200)
  assert.equal((await hook({ data: { id: `ref_pay_${id}`, type: 'refund', attributes: { status: 'failed' } } })).status, 200)
  const again = await db.purchase.findUniqueOrThrow({ where: { id } })
  assert.deepEqual([again.status, !!again.trouble], ['PAID', true], 'a refund that failed later comes back to the team')
})

test('PayMongo down or not set up: nothing is charged or kept', async () => {
  setTill(paymongo('sk_test_x', 'http://127.0.0.1:9'))
  const before = await db.purchase.count({ where: { user: { email: emailOf('ben') } } })
  assert.equal((await buy(ben, { what: 'extension', side: 'left' })).body.error, 'pay_down')
  assert.equal(await db.purchase.count({ where: { user: { email: emailOf('ben') } } }), before)
  setTill(null)
  assert.equal((await buy(ben, { what: 'extension', side: 'left' })).body.error, 'pay_closed')
  setTill(undefined)
})
