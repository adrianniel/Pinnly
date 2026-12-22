import { randomBytes } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { Router } from 'express'
import { bad, HttpError } from '../http.js'

/*
 * Profile photos, as files in one folder, named at random. A name can't be
 * guessed, and is only told to people who may see the wall; a new photo gets a
 * new name, so browsers can keep each one for good. To move to a storage
 * service later, only this file changes.
 */
const DIR = path.resolve(process.env.UPLOAD_DIR ?? 'uploads')
const KEY = /^[A-Za-z0-9_-]{32}\.(jpg|png|webp)$/
export const MAX_PHOTO = 16 * 1024 * 1024

/** What kind of picture the bytes are, whatever the request says. */
function kindOf(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length < 16) return null
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

/** Keep a photo; its key is for User.photoKey. */
export async function keepPhoto(body: unknown): Promise<string> {
  const kind = Buffer.isBuffer(body) ? kindOf(body) : null
  if (!kind) throw bad('photo', 'Use a JPEG, PNG or WebP photo.')
  const key = `${randomBytes(24).toString('base64url')}.${kind}`
  await mkdir(DIR, { recursive: true })
  await writeFile(path.join(DIR, key), body as Buffer, { flag: 'wx' })
  return key
}

/** Let a photo go. One that's gone already is fine. */
export async function dropPhoto(key: string | null) {
  if (key && KEY.test(key)) await rm(path.join(DIR, key), { force: true })
}

/** Where the API serves it. */
export const photoPath = (key: string | null) => (key ? `/photos/${key}` : null)

export const photos = Router()

photos.get('/:key', (req, res, next) => {
  const gone = () => next(new HttpError(404, 'photo', 'That photo is gone.'))
  if (!KEY.test(req.params.key)) return gone()
  res.set({ 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" })
  res.sendFile(req.params.key, { root: DIR, maxAge: '365d', immutable: true, cacheControl: true }, (err) => {
    if (err && !res.headersSent) gone()
  })
})
