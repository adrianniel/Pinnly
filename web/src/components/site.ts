"use client";

import { useSyncExternalStore } from "react";
import { api } from "./api";

/*
 * How Pinnly runs right now, as the team set it on the admin side: whether it
 * is up, what's allowed, the prices and rewards, and the newest announcement
 * for each kind of wall. Asked for once, then again when you come back to the
 * tab (each half minute while it's down). The API enforces all of it.
 */

export type Announcement = { id: string; title: string; body: string };
export type Site = {
  maintenance: boolean;
  signups: boolean;
  anonymous: boolean;
  /** In pesos. */
  prices: { extension: number; reveal: number };
  /** Friends it takes for each free one. */
  rewards: { extension: number; reveal: number };
  announcements: { free: Announcement | null; plus: Announcement | null };
};

/** Until the API has answered. */
const START: Site = {
  maintenance: false,
  signups: true,
  anonymous: true,
  prices: { extension: 49, reveal: 99 },
  rewards: { extension: 20, reveal: 40 },
  announcements: { free: null, plus: null },
};

let site = START;
let askedAt = 0;
const listeners = new Set<() => void>();
const set = (next: Site) => {
  site = next;
  listeners.forEach((l) => l());
};

export async function loadSite() {
  askedAt = Date.now();
  const answer = await api<Site>("/site");
  if (answer.ok) set(answer);
}

const MINUTE = 60_000;
let timer = 0;
const onBack = () => document.visibilityState === "visible" && Date.now() - askedAt > MINUTE && void loadSite();
/** An answer said it's down (see api.ts). */
const onDown = () => !site.maintenance && set({ ...site, maintenance: true });

function subscribe(l: () => void) {
  if (!listeners.size) {
    if (!askedAt) void loadSite();
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("pinnly-maintenance", onDown);
    timer = window.setInterval(() => site.maintenance && document.visibilityState === "visible" && void loadSite(), MINUTE / 2);
  }
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    document.removeEventListener("visibilitychange", onBack);
    window.removeEventListener("pinnly-maintenance", onDown);
    clearInterval(timer);
  };
}

export const useSite = (): Site =>
  useSyncExternalStore(
    subscribe,
    () => site,
    () => START,
  );

export const peso = (n: number) => `₱${n.toLocaleString("en-US")}`;

/** What it costs now. */
export function Price({ of }: { of: keyof Site["prices"] }) {
  return peso(useSite().prices[of]);
}
