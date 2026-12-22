import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

/*
 * Passwords are kept as scrypt hashes: "scrypt$logN$r$p$salt$hash". The costs
 * are stored with each one, so they can be raised later without breaking old ones.
 */
const COST = { logN: 15, r: 8, p: 3 }

const derive = (password: string, salt: Buffer, { logN, r, p }: typeof COST) =>
  new Promise<Buffer>((resolve, reject) => {
    const N = 2 ** logN
    const opts: ScryptOptions = { N, r, p, maxmem: 256 * N * r }
    // The same password typed on another keyboard can come as different code points.
    scrypt(password.normalize('NFKC'), salt, 32, opts, (err, key) => (err ? reject(err) : resolve(key)))
  })

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, COST)
  return ['scrypt', COST.logN, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

let decoy: Promise<string> | undefined

/** Whether it's the right password. With no hash to check, it takes as long and says no. */
export async function checkPassword(password: string, stored: string | null | undefined) {
  const real = stored ?? (await (decoy ??= hashPassword(randomBytes(16).toString('hex'))))
  const [, logN, r, p, salt, hash] = real.split('$')
  const want = Buffer.from(hash, 'base64url')
  const got = await derive(password, Buffer.from(salt, 'base64url'), { logN: Number(logN), r: Number(r), p: Number(p) })
  return got.length === want.length && timingSafeEqual(got, want) && !!stored
}
