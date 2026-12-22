"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, photoUrl, type Answer } from "../api";
import type { ReportReason, ReportStatus, UserStatus } from "./data";
import { toast } from "./ui";

/*
 * The admin side's real data, from the API: who's in, the reports, the
 * accounts and the log. The API checks every request; a session that has shut
 * says so in any answer, and the shell goes back to its door.
 */

/** The admin session as the API tells it (GET /admin/session). */
export type Gate = { state: "none" } | { state: "code" } | OpenGate;
export type OpenGate = { state: "open"; me: { name: string; username: string }; since: number; idleMinutes: number; waiting: number };

export type LogEntry = {
  id: string;
  /** Epoch ms. */
  at: number;
  area: "users" | "reports" | "site" | "session";
  action: string;
  target: string;
  detail?: string;
  reportId?: string;
  by: string;
};

export type LivePerson = { username: string; name: string; photo: string | null; status: UserStatus; until: number | null; joinedAt: number; deleted: boolean };

export type LiveReport = {
  id: string;
  noteId: string;
  message: string;
  anonymous: boolean;
  signedAs: string | null;
  /** Off the wall, whoever took it down. */
  gone: boolean;
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  /** Hours ago. */
  at: number;
  alsoReported: number;
  sender: LivePerson;
  /** Reports on the sender's other notes. */
  past: number;
  wall: LivePerson;
  /** Null once their account is gone. */
  reporter: LivePerson | null;
  log: LogEntry | null;
};

export type LiveUser = {
  username: string;
  name: string;
  email: string;
  photo: string | null;
  /** Days since they joined. */
  joined: number;
  /** Hours since they were last on, a day at most behind. Null when they're logged out everywhere. */
  lastSeen: number | null;
  extensions: number;
  revealsBought: number;
  notesOnWall: number;
  notesPinned: number;
  friends: number;
  reportsAgainst: number;
  reportsMade: number;
  status: UserStatus;
  until: number | null;
  verified: boolean;
  private: boolean;
  closed: boolean;
  signup: "email" | "google";
  /** In pesos. */
  spent: number;
  deleted: boolean;
};

type RawUser = Omit<LiveUser, "joined" | "lastSeen"> & { joinedAt: number; seenAt: number | null };
type RawDetail = Omit<UserDetail, "user" | "reports"> & { user: RawUser; reports: (Omit<UserDetail["reports"][number], "reason"> & { reason: Reason })[] };
export type UserDetail = {
  user: LiveUser;
  payments: { id: string; product: "extension" | "reveal"; amount: number; provider: string | null; ref: string | null; at: number; status: "pending" | "paid" | "failed" | "refunded" }[];
  reports: { id: string; message: string; wall: string; anonymous: boolean; reason: ReportReason; status: ReportStatus; at: number }[];
  pinned: { id: string; message: string; wall: string; anonymous: boolean; hidden: boolean; reports: number; at: number }[];
  messages: { id: string; text: string; at: number }[];
  teamNotes: { id: string; text: string; at: number }[];
  history: LogEntry[];
};

type Reason = "HURTFUL" | "PRIVATE_INFO" | "SPAM" | "OTHER";
const REASON: Record<Reason, ReportReason> = {
  HURTFUL: "It's hurtful or bullying",
  PRIVATE_INFO: "It shares someone's private info",
  SPAM: "It's spam",
  OTHER: "Something else",
};

export type Queue = { counts: Record<ReportStatus, number>; reports: LiveReport[] };
export type RawQueue = { counts: Queue["counts"]; reports: (Omit<LiveReport, "reason"> & { reason: Reason })[]; logs?: string[] };

const hoursAgo = (ms: number) => Math.max(0, (Date.now() - ms) / 3600_000);
const withPhoto = <T extends { photo: string | null }>(p: T): T => ({ ...p, photo: photoUrl(p.photo) });

export const toQueue = (q: RawQueue): Queue => ({
  counts: q.counts,
  reports: q.reports.map((r) => ({
    ...r,
    reason: REASON[r.reason],
    at: hoursAgo(r.at),
    sender: withPhoto(r.sender),
    wall: withPhoto(r.wall),
    reporter: r.reporter && withPhoto(r.reporter),
  })),
});

const toUser = ({ joinedAt, seenAt, ...u }: RawUser): LiveUser => ({ ...withPhoto(u), joined: hoursAgo(joinedAt) / 24, lastSeen: seenAt === null ? null : hoursAgo(seenAt) });
export const toUsers = (a: { users: RawUser[]; total: number }) => ({ total: a.total, users: a.users.map(toUser) });
export const toDetail = (d: RawDetail): UserDetail => ({ ...d, user: toUser(d.user), reports: d.reports.map((r) => ({ ...r, reason: REASON[r.reason] })) });
export type { RawDetail };

/** The end of an id, enough to tell records apart: as in the log. */
export const short = (id: string) => id.slice(-6);

/* ------------------------------------------------------------ Asking */

const OUT = "pinnly-admin-out";

/** Ask the admin API. If the session has shut, the shell hears of it. */
export async function ask<T>(path: string, body?: object): Promise<Answer<T>> {
  const answer = await api<T>(`/admin${path}`, body);
  if (!answer.ok && answer.error === "admin_out") window.dispatchEvent(new Event(OUT));
  return answer;
}

/** Change something. Says what went wrong, if it did; null then. */
export async function send<T>(path: string, body: object = {}): Promise<T | null> {
  const answer = await ask<T>(path, body);
  if (answer.ok) return answer;
  toast(answer.message, true);
  return null;
}

/** When the session has shut. */
export function onOut(fn: () => void) {
  window.addEventListener(OUT, fn);
  return () => window.removeEventListener(OUT, fn);
}

/** Something from the API, loaded on arrival. `read` must stay the same between renders. */
export function useLive<Raw, T>(path: string, read: (raw: Raw) => T) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const answer = await ask<Raw>(path);
    if (answer.ok) {
      setData(read(answer));
      setError("");
    } else setError(answer.message);
  }, [path, read]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sets only once the answer is in
    void load();
  }, [load]);
  return { data, setData, error, load };
}

/* ------------------------------------------------------------ Waiting reports */

let waiting = 0;
const watchers = new Set<() => void>();
/** How many open reports there are, for the count in the menu. */
export function setWaiting(n: number) {
  waiting = n;
  watchers.forEach((fn) => fn());
}
const watch = (fn: () => void) => {
  watchers.add(fn);
  return () => void watchers.delete(fn);
};
export const useWaiting = () =>
  useSyncExternalStore(
    watch,
    () => waiting,
    () => 0,
  );
