import type { Wall } from '../generated/prisma/client.js'

type Closing = Pick<Wall, 'teamClosed' | 'teamClosedUntil'>

/** Closed to new notes by the team, for now: till when (null: until they open it), or null when it isn't. */
export const teamClosing = (w: Closing) => (w.teamClosed && (!w.teamClosedUntil || w.teamClosedUntil > new Date()) ? { until: w.teamClosedUntil?.getTime() ?? null } : null)

/** No one can pin on it: its owner closed it, or the team did. */
export const isClosed = (w: Closing & Pick<Wall, 'closed'>) => w.closed || !!teamClosing(w)
