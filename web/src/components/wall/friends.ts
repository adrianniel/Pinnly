"use client";

import { useSyncExternalStore } from "react";
import { FRIENDS, REQUESTS_IN, REQUESTS_OUT, WALLS, type Friendship } from "./sample";

/*
 * Who you're friends with, shared by everything that shows it (a wall's
 * details, a note's author), so adding someone from one shows everywhere.
 * Sample data until accounts open: it lasts until the page reloads.
 */

const changed = new Map<string, Friendship>();
const listeners = new Set<() => void>();

const has = (list: { username: string }[], u: string) => list.some((p) => p.username === u);

export function friendshipOf(username: string): Friendship {
  return (
    changed.get(username) ??
    WALLS[username]?.friendship ??
    (has(FRIENDS, username) ? "friends" : has(REQUESTS_OUT, username) ? "sent" : has(REQUESTS_IN, username) ? "incoming" : "none")
  );
}

function setFriendship(username: string, state: Friendship) {
  changed.set(username, state);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** You and this person: friends, a request either way, or neither. */
export function useFriendship(username: string) {
  const state = useSyncExternalStore(
    subscribe,
    () => friendshipOf(username),
    () => friendshipOf(username),
  );
  return [state, (s: Friendship) => setFriendship(username, s)] as const;
}
