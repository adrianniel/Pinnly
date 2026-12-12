/*
 * Inviting friends to Pinnly: a link that opens the landing page straight on
 * "Create account", saying who invited them, and a short message to send it
 * with, in any chat. The link is this site's own address, so it's
 * pinnly.app once live.
 */

/** Who invited this visitor, kept for the visit (see JoinRegion). */
export const INVITED_BY = "pinnly:invited-by";

export const inviteLink = (username: string) => `${window.location.origin}/?invite=${encodeURIComponent(username)}`;

export const inviteMessage = (username: string) =>
  `Hey! I'm on Pinnly, a wall where friends pin notes for each other (even anonymously). Make yours, then pin me something on @${username}: ${inviteLink(username)}`;

/** A username from a link, cleaned: only what a username can hold. */
export const cleanInviter = (raw: string | null) => (raw ?? "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9._]/g, "").slice(0, 20);
