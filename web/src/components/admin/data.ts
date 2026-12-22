/* Words and types the admin screens share. */

export type UserStatus = "active" | "warned" | "suspended" | "banned";
export type ReportReason = "It's hurtful or bullying" | "It shares someone's private info" | "It's spam" | "Something else";
export type ReportStatus = "open" | "removed" | "dismissed" | "escalated";

export { peso } from "../site";

/** "just now", "5m ago", "3h ago", "2d ago", from hours ago. */
export function agoHours(h: number) {
  if (h < 1 / 60) return "just now";
  if (h < 1) return `${Math.round(h * 60)}m ago`;
  if (h < 24) return `${Math.round(h)}h ago`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d ago` : `${Math.round(d / 30)}mo ago`;
}

export const agoMs = (at: number) => agoHours((Date.now() - at) / 3600_000);
