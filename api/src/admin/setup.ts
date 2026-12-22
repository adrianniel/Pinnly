import 'dotenv/config'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { db } from '../db.js'
import { makeAdmin } from './account.js'

/* npm run admin:setup: makes the team account, or gives it a new password and authenticator. */
let quiet = false
const out = new Writable({ write: (chunk, _enc, done) => void (quiet ? done() : process.stdout.write(chunk, done)) })
const rl = createInterface({ input: process.stdin, output: out, terminal: true })
const hidden = async (q: string) => {
  process.stdout.write(q)
  quiet = true
  const v = await rl.question('')
  quiet = false
  process.stdout.write('\n')
  return v
}

try {
  const email = (await rl.question('Email for the team account: ')).trim()
  const password = await hidden('Password (12 characters or more, not shown): ')
  if ((await hidden('The same password again: ')) !== password) throw new Error("The two passwords don't match.")
  const secret = await makeAdmin(email, password)
  console.log(`
The team account is ready. Log in as "admin", or with that email.

In your authenticator app, add an account by hand (setup key, time based):
  Name: Pinnly admin
  Key:  ${secret.match(/.{4}/g)!.join(' ')}

This key is shown once. Keep it private. Lost it? Run this again.`)
} catch (err) {
  console.error(`\n${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
} finally {
  rl.close()
  await db.$disconnect()
}
