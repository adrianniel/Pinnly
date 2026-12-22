import type { Prisma } from '../generated/prisma/client.js'
import { sendMail } from '../mail.js'
import type { Tx } from '../walls/view.js'
import type { Admin } from './session.js'

/* What every admin action leaves behind: a line in the log, and word to the person it's about. */

export type Entry = {
  area: 'users' | 'reports' | 'content' | 'feedback' | 'income' | 'site' | 'session'
  action: string
  target: string
  detail?: string
  userId?: string
  reportId?: string
  undo?: Prisma.InputJsonValue
}

/** Log it, in the same transaction as the change: neither happens without the other. */
export const log = (tx: Tx, admin: Admin, e: Entry) =>
  tx.adminLog.create({ data: { ...e, target: e.target.slice(0, 255), detail: e.detail?.slice(0, 1000), adminId: admin.id }, select: { id: true } })

/** The end of an id, enough to tell records apart on screen. */
export const short = (id: string) => id.slice(-6)

/** Email someone what the team did. A failed email doesn't undo the decision; it's in the API's log. */
export const tellThem = (to: string, text: string) =>
  void sendMail({ to, subject: 'A message from the Pinnly team', body: `${text}\n\nThe Pinnly team` }).catch((err) => console.error('team email failed:', err))

export const seenLog = {
  select: { id: true, createdAt: true, area: true, action: true, target: true, detail: true, reportId: true, admin: { select: { name: true } } },
} satisfies Prisma.AdminLogDefaultArgs

export const logView = (e: Prisma.AdminLogGetPayload<typeof seenLog>) => ({
  id: e.id,
  at: e.createdAt.getTime(),
  area: e.area,
  action: e.action,
  target: e.target,
  detail: e.detail ?? undefined,
  reportId: e.reportId ?? undefined,
  by: e.admin?.name ?? 'The team',
})
