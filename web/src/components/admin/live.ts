"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, photoUrl, type Answer } from "../api";
import type { ReportReason, ReportStatus, UserStatus } from "./data";
import type { Feedback, FeedbackKind } from "../wall/Feedback";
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
  area: "users" | "reports" | "content" | "feedback" | "income" | "site" | "session";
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

/** Something with a person who may be gone, their photo made an address on this site. */
const withFrom = <T extends { from: LivePerson | null }>(x: T): T => ({ ...x, from: x.from && withPhoto(x.from) });

/* ------------------------------------------------------------ Feedback */

export type LiveFeedback = {
  id: string;
  kind: FeedbackKind;
  message: string;
  page: string;
  /** They said yes, and there's still someone to write to. */
  mayReply: boolean;
  status: Feedback["status"];
  reply: string | null;
  /** Epoch ms. */
  at: number;
  /** Null once their account is gone. */
  from: LivePerson | null;
};
export type Inbox = { total: number; feedback: LiveFeedback[] };
export const toInbox = (a: Inbox): Inbox => ({ total: a.total, feedback: a.feedback.map(withFrom) });

/* ------------------------------------------------------------ Notes and walls */

export type NoteFilter = "all" | "reported" | "held" | "hidden" | "anonymous";
export type LiveNote = {
  id: string;
  message: string;
  anonymous: boolean;
  signedAs: string | null;
  at: number;
  /** On the wall, hidden by the team, held for a blocked word, or taken down by the wall's owner. */
  state: "up" | "hidden" | "held" | "gone";
  heldFor: string | null;
  approved: boolean;
  reports: number;
  /** The report it was removed over, if one was. */
  removedBy: string | null;
  sender: LivePerson;
  wall: LivePerson;
};
export type NoteList = { total: number; words: string[]; counts: Record<NoteFilter, number>; notes: LiveNote[] };
export const toNotes = (a: NoteList): NoteList => ({ ...a, notes: a.notes.map((n) => ({ ...n, sender: withPhoto(n.sender), wall: withPhoto(n.wall) })) });

export type LiveWall = {
  owner: LivePerson;
  extensions: number;
  private: boolean;
  closed: boolean;
  /** Closed by the team, till then (null: until reopened). */
  team: { until: number | null } | null;
  notes: number;
  reports: number;
  activeAt: number;
};
export type WallList = { total: number; walls: LiveWall[] };
export const toWalls = (a: WallList): WallList => ({ total: a.total, walls: a.walls.map((w) => ({ ...w, owner: withPhoto(w.owner) })) });

/* ------------------------------------------------------------ Announcements and settings */

export type Audience = "everyone" | "free" | "plus";
export type LiveAnnouncement = { id: string; title: string; body: string; audience: Audience; at: number; active: boolean };
export type Board = { reach: Record<Audience, number>; announcements: LiveAnnouncement[] };
export const toBoard = (a: Board): Board => a;

export type Settings = {
  maintenance: boolean;
  signups: boolean;
  anonymous: boolean;
  blockedWords: string[];
  /** Hours. */
  newAccountWait: number;
  pinsPerHour: number;
  /** In pesos. */
  extensionPrice: number;
  revealPrice: number;
  /** Friends it takes. */
  extensionReward: number;
  revealReward: number;
};
export type Sheet = {
  settings: Settings;
  changed: Record<"site" | "safety" | "prices" | "rewards", { at: number; detail: string | null } | null>;
  signIns: { id: string; at: number }[];
  signedOutAll: number | null;
};
export const toSheet = (a: Sheet): Sheet => a;

/* ------------------------------------------------------------ Income and overview */

export type Product = "extension" | "reveal";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type LivePayment = {
  id: string;
  product: Product;
  /** In pesos. */
  amount: number;
  status: PaymentStatus;
  provider: string | null;
  method: string | null;
  ref: string | null;
  side: string | null;
  /** They have what they paid for. */
  given: boolean;
  /** Why the team has to look at it. */
  trouble: string | null;
  at: number;
  from: LivePerson | null;
};
const METHODS: Record<string, string> = { gcash: "GCash", paymaya: "Maya", card: "Card", grab_pay: "GrabPay", shopee_pay: "ShopeePay", qrph: "QR Ph", billease: "BillEase", dob: "Online banking" };
/** What they paid with, as people call it. */
export const methodName = (m: string | null) => (m ? (METHODS[m] ?? m) : null);
export type Till = { total: number; people: number; payments: LivePayment[] };
export const toTill = (a: Till): Till => ({ ...a, payments: a.payments.map(withFrom) });

type TodoReport<R> = { id: string; reason: R; at: number; message: string; wall: string; alsoReported: number };
export type Today<R = ReportReason> = {
  maintenance: boolean;
  signupsOpen: boolean;
  /** `on`: in about the last day. */
  users: { total: number; week: number; before: number; on: number; paying: number };
  counts: { open: number; escalated: number; feedback: number; problems: number; held: number; payments: number };
  open: TodoReport<R>[];
  escalated: TodoReport<R>[];
  feedback: LiveFeedback[];
  watch: { username: string; name: string; reports: number }[];
  signups: number[];
  sales: { at: number; amount: number; product: Product }[];
  recent: LogEntry[];
};
const inWords = (r: TodoReport<Reason>) => ({ ...r, reason: REASON[r.reason] });
export const toToday = (a: Today<Reason>): Today => ({ ...a, open: a.open.map(inWords), escalated: a.escalated.map(inWords), feedback: a.feedback.map(withFrom) });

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

/** Something from the API, loaded on arrival, and again when the path changes (what was there stays meanwhile). `read` must stay the same between renders. */
export function useLive<Raw, T>(path: string, read: (raw: Raw) => T) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  // Asked again before the answer came: only the last one counts.
  const last = useRef(0);
  const load = useCallback(async () => {
    const turn = ++last.current;
    const answer = await ask<Raw>(path);
    if (turn !== last.current) return;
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
