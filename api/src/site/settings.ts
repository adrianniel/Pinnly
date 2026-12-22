import type { Request, RequestHandler, Response } from 'express'
import { adminState } from '../admin/session.js'
import { db } from '../db.js'
import type { SiteSettings } from '../generated/prisma/client.js'
import { HttpError } from '../http.js'
import type { Tx } from '../walls/view.js'

/*
 * How Pinnly runs, as the team set it (admin/settings.ts changes it). Read
 * from the database each time, so a change counts at once. The tests use a
 * row of their own.
 */
export const SITE_ID = Number(process.env.SITE_SETTINGS_ID ?? 1)

export type Site = Omit<SiteSettings, 'blockedWords' | 'updatedAt'> & { blockedWords: string[] }

export const DEFAULTS: Site = {
  id: SITE_ID,
  maintenance: false,
  signups: true,
  anonymous: true,
  blockedWords: [],
  newAccountWait: 0,
  pinsPerHour: 20,
  extensionPrice: 49,
  revealPrice: 99,
  extensionReward: 20,
  revealReward: 40,
}

export async function getSite(tx: Tx = db): Promise<Site> {
  const row = await tx.siteSettings.findUnique({ where: { id: SITE_ID } })
  if (!row) return DEFAULTS
  const { updatedAt: _, blockedWords, ...rest } = row
  return { ...rest, blockedWords: Array.isArray(blockedWords) ? blockedWords.filter((w): w is string => typeof w === 'string') : [] }
}

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')

/** The first blocked word in any of these texts. Capitals don't matter. */
export function blockedWord(words: string[], ...texts: (string | null | undefined)[]) {
  const all = plain(texts.filter(Boolean).join('\n'))
  return words.find((w) => w && all.includes(plain(w))) ?? null
}

export const isTeam = async (req: Request, res: Response) => (await adminState(req, res)).state === 'open'

export const backSoon = () => new HttpError(503, 'maintenance', "Pinnly is taking a short break. We'll be back soon.")

/** What still answers during maintenance: who you are, and the team's way in. */
const ALWAYS = new Set(['/auth/me', '/auth/login', '/auth/logout'])

/** Maintenance: everyone but the team waits. */
export const openForAll: RequestHandler = async (req, res, next) => {
  if (!ALWAYS.has(req.path) && (await getSite()).maintenance && !(await isTeam(req, res))) throw backSoon()
  next()
}
