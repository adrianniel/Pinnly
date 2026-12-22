/*
 * The admin account: one, for the person who runs Pinnly. There's no sign-up
 * for it: `npm run admin:setup` in the API makes it. Log in (the same form
 * everyone uses) sends it on to /admin, which asks for a 6-digit code from an
 * authenticator app before it opens. The API checks all of it, on every
 * request (see api/src/admin/session.ts); nothing here is for security.
 */

/** Usernames no one can take at sign-up or by renaming: they'd look official. The API has the same list. */
export const RESERVED_USERNAMES = ["admin", "pinnly", "pako", "support", "help", "staff", "moderator", "mod", "team", "official", "root", "system"];

export const isReserved = (username: string) => RESERVED_USERNAMES.includes(username.trim().toLowerCase().replace(/^@/, ""));

/** How long the admin side stays open with nothing done, in ms: IDLE in the API. */
export const ADMIN_IDLE_MS = 30 * 60 * 1000;
