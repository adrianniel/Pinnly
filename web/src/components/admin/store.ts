"use client";

import { useSyncExternalStore } from "react";
import { ANNOUNCEMENTS, SETTINGS, type Announcement, type ReportStatus, type SiteSettings, type UserStatus } from "./data";
import type { Feedback } from "../wall/Feedback";
import { isRecord, local } from "../storage";

/*
 * What the admin has changed, on top of the sample data: kept on this device
 * so the screens remember it, until the API takes these actions for real.
 * Every change goes through act(), which also writes the audit log: what
 * was done, to what, why, and when. The backend will keep the same log.
 */

export type AuditEntry = {
  id: string;
  /** Epoch ms. */
  at: number;
  /** A short verb phrase: "Suspended", "Removed note", "Changed price"... */
  action: string;
  /** What it was done to: "@user", "note n901", "site"... */
  target: string;
  /** The reason given, or what changed. */
  detail?: string;
  area: "users" | "reports" | "feedback" | "content" | "income" | "site" | "session";
};

export type UserOverride = {
  status?: UserStatus;
  verified?: boolean;
  /** Suspended until (epoch ms). */
  until?: number;
  /** Private notes the team keeps on this account. */
  notes?: string[];
  /** Messages the team sent them. */
  messages?: { at: number; text: string }[];
};

export type AdminState = {
  users: Record<string, UserOverride>;
  reports: Record<string, ReportStatus>;
  feedback: Record<string, { status?: Feedback["status"]; reply?: string }>;
  /** Notes hidden by the team. */
  hiddenNotes: string[];
  /** Payments refunded by the team. */
  refunds: string[];
  settings: SiteSettings;
  announcements: Announcement[];
  audit: AuditEntry[];
};

const KEY = "pinnly:admin-state";
const EVENT = "pinnly-admin-state";

const START: AdminState = {
  users: {},
  reports: {},
  feedback: {},
  hiddenNotes: [],
  refunds: [],
  settings: SETTINGS,
  announcements: ANNOUNCEMENTS,
  audit: [],
};

let cache: AdminState | null = null;
let cacheRaw: string | null = null;

function read(): AdminState {
  const raw = local.get(KEY);
  if (cache && raw === cacheRaw) return cache;
  cacheRaw = raw;
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {}
  cache = isRecord(parsed) ? merge(parsed) : START;
  return cache;
}

/** Saved state over the defaults, field by field: a wrong type falls back, and settings added later get their default. */
function merge(s: Record<string, unknown>): AdminState {
  const rec = <T,>(v: unknown, d: T): T => (isRecord(v) ? (v as T) : d);
  const list = <T,>(v: unknown, d: T[]): T[] => (Array.isArray(v) ? (v as T[]) : d);
  const set = rec<Partial<SiteSettings>>(s.settings, {});
  return {
    users: rec(s.users, START.users),
    reports: rec(s.reports, START.reports),
    feedback: rec(s.feedback, START.feedback),
    hiddenNotes: list(s.hiddenNotes, START.hiddenNotes),
    refunds: list(s.refunds, START.refunds),
    settings: {
      ...SETTINGS,
      ...set,
      blockedWords: list(set.blockedWords, SETTINGS.blockedWords),
      prices: { ...SETTINGS.prices, ...rec(set.prices, {}) },
      rewards: { ...SETTINGS.rewards, ...rec(set.rewards, {}) },
    },
    announcements: list(s.announcements, START.announcements),
    audit: list(s.audit, START.audit),
  };
}

function write(next: AdminState) {
  const raw = JSON.stringify(next);
  local.set(KEY, raw);
  cache = next;
  cacheRaw = raw;
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (fn: () => void) => {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
};

/** The admin's changes, live: re-renders when any screen changes them. */
export function useAdminState(): AdminState {
  return useSyncExternalStore(subscribe, read, () => START);
}

/**
 * Change the admin state and log it. Every admin action goes through here.
 *
 *   act(s => ({ ...s, reports: { ...s.reports, r101: "removed" } }),
 *       { action: "Removed note", target: "note n900", detail: "Bullying", area: "reports" })
 */
export function act(change: (s: AdminState) => AdminState, log: Omit<AuditEntry, "id" | "at">) {
  const now = Date.now();
  const next = change(read());
  write({ ...next, audit: [{ ...log, id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now }, ...next.audit].slice(0, 500) });
}

/** Log something that changes no state (a sign-in, an export). */
export const logOnly = (log: Omit<AuditEntry, "id" | "at">) => act((s) => s, log);

/** One user's changes (or none). */
export const userOverride = (s: AdminState, username: string): UserOverride => s.users[username] ?? {};

/** Update one user's changes. */
export const withUser = (s: AdminState, username: string, patch: (u: UserOverride) => UserOverride): AdminState => ({
  ...s,
  users: { ...s.users, [username]: patch(userOverride(s, username)) },
});
