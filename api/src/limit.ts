import { HttpError } from './http.js'

/*
 * How often something may be tried, counted in memory: enough for one API
 * process. With more than one, move the counts to the database.
 */
const hits = new Map<string, { n: number; until: number }>()

/** Count a try for this key; past `max` within `ms`, it's refused. */
export function limit(key: string, max: number, ms: number) {
  const now = Date.now()
  const h = hits.get(key)
  if (!h || h.until <= now) {
    hits.set(key, { n: 1, until: now + ms })
    return
  }
  if (h.n >= max) throw new HttpError(429, 'too_many', 'Too many tries. Wait a little, then try again.')
  h.n++
}

/** It worked: this key starts over. */
export const unlimit = (key: string) => void hits.delete(key)

/** For tests. */
export const resetLimits = () => hits.clear()

setInterval(() => {
  const now = Date.now()
  for (const [k, h] of hits) if (h.until <= now) hits.delete(k)
}, 60_000).unref()
