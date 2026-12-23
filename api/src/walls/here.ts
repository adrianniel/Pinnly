import { db } from '../db.js'
import { limit } from '../limit.js'

/*
 * Who is on each wall right now, and counting visits. Kept in memory: enough
 * for one API process, and who came by is never written down, only how many.
 * A restart forgets it, and the pages open then say "I'm here" again.
 */
const MINUTE = 60_000
/** Not heard from in this long: gone. Pages say they're here every 25 seconds. */
const HERE_FOR = MINUTE
/** Back within this long is the same visit. */
const SAME_VISIT = 30 * MINUTE

const walls = new Map<string, Map<string, { at: number; gone: boolean }>>()

/** The day in the Philippines (UTC+8, no daylight saving), as 2026-12-31. */
const today = () => new Date(Date.now() + 8 * 60 * MINUTE).toISOString().slice(0, 10)

/** Visits today, from what the wall's row says. */
export const countOn = (wall: { visitDay: string | null; visitsToday: number }) => (wall.visitDay === today() ? wall.visitsToday : 0)

/** Someone is on this wall: how many are, them included, and 1 if this began a visit. */
export async function arrive(wallId: string, key: string, owner: boolean, ip: string | undefined) {
  const now = Date.now()
  const on = walls.get(wallId) ?? new Map<string, { at: number; gone: boolean }>()
  walls.set(wallId, on)
  const before = on.get(key)
  let counted = 0
  if (!owner && (!before || now - before.at > SAME_VISIT)) {
    // Past this many new ones from one address, it's not people coming by.
    try {
      limit(`visits:${wallId}:${ip}`, 60, 60 * MINUTE)
      counted = 1
    } catch {
      return { here: count(on, now) + 1, counted }
    }
  }
  on.set(key, { at: now, gone: false })
  if (counted) {
    const day = today()
    // MariaDB sets these left to right: visitDay is still the old one when visitsToday reads it.
    await db.$executeRaw`UPDATE Wall SET visits = visits + 1, visitsToday = IF(visitDay = ${day}, visitsToday + 1, 1), visitDay = ${day} WHERE id = ${wallId}`
  }
  return { here: count(on, now), counted }
}

export function leave(wallId: string, key: string) {
  const one = walls.get(wallId)?.get(key)
  if (one) one.gone = true
}

const count = (on: Map<string, { at: number; gone: boolean }>, now: number) => [...on.values()].filter((v) => !v.gone && now - v.at <= HERE_FOR).length

setInterval(() => {
  const now = Date.now()
  for (const [id, on] of walls) {
    for (const [key, v] of on) if (now - v.at > SAME_VISIT) on.delete(key)
    if (!on.size) walls.delete(id)
  }
}, MINUTE).unref()
