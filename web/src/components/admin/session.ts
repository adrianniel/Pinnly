import { session } from "../storage";

/*
 * The admin account: one, for the person who runs Pinnly. There's no sign-up
 * for it. Log in (the same form everyone uses) checks the name first: the
 * admin's email or username switches the flow to the admin side, which asks
 * for a 6-digit code before it opens.
 *
 * Design phase only: no server yet, so nothing here is a real check. The
 * backend will hold the role on the account, check the password and a real
 * one-time code (an authenticator app), and refuse every /admin request that
 * isn't from that session. Never trust this file for security.
 */

export const ADMIN_ACCOUNT = { name: "Pinnly Admin", username: "admin", email: "admin@pinnly.app" };

/** Usernames no one can take at sign-up or by renaming: they'd look official. */
export const RESERVED_USERNAMES = ["admin", "pinnly", "pako", "support", "help", "staff", "moderator", "mod", "team", "official", "root", "system"];

export const isReserved = (username: string) => RESERVED_USERNAMES.includes(username.trim().toLowerCase().replace(/^@/, ""));

/** Whether a login (email or username) is the admin's. */
export const isAdminLogin = (login: string) => {
  const q = login.trim().toLowerCase().replace(/^@/, "");
  return q === ADMIN_ACCOUNT.username || q === ADMIN_ACCOUNT.email;
};

/** Set by Log in: the password step is done, the code step is next. */
const PENDING = "pinnly:admin-pending";
/** The admin session for this tab, once the code is in. */
const SESSION = "pinnly:admin-session";
/** How long an admin session lasts with no activity, in ms. */
export const ADMIN_IDLE_MS = 30 * 60 * 1000;

export type AdminSession = { username: string; since: number; seen: number };

export const startAdminLogin = () => session.set(PENDING, String(Date.now()));
export const adminPending = () => {
  const at = Number(session.get(PENDING) ?? 0);
  // The code step waits 10 minutes, then Log in again.
  return at > 0 && Date.now() - at < 10 * 60 * 1000;
};

export function openAdminSession() {
  session.remove(PENDING);
  const now = Date.now();
  session.set(SESSION, JSON.stringify({ username: ADMIN_ACCOUNT.username, since: now, seen: now } satisfies AdminSession));
}

/** The admin session, if open and not idle too long. Only reads: checking doesn't count as activity. */
export function adminSession(): AdminSession | null {
  try {
    const s = JSON.parse(session.get(SESSION) ?? "null") as AdminSession | null;
    if (!s || !Number.isFinite(s.seen)) return null;
    if (Date.now() - s.seen > ADMIN_IDLE_MS) {
      session.remove(SESSION);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

/** The admin did something: the idle clock starts again. Null if the session had already ended. */
export function touchAdminSession(): AdminSession | null {
  const s = adminSession();
  if (!s) return null;
  const next = { ...s, seen: Date.now() };
  session.set(SESSION, JSON.stringify(next));
  return next;
}

export function closeAdminSession() {
  session.remove(SESSION);
  session.remove(PENDING);
}
