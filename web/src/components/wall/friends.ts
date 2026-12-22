"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api, photoUrl } from "../api";
import { tabWall } from "../newWall";
import { tell } from "./Notice";
import type { Friendship, Person } from "./model";

/*
 * Your friends, and requests either way, shared by everything that shows them
 * (the menu, a wall's details, a note's author), so adding someone from one
 * shows everywhere. The API keeps them: a change shows at once and is sent in
 * the background; if it doesn't go through, a note says so and the lists go
 * back to how the API has them.
 */

type Lists = { friends: Person[]; incoming: Person[]; sent: Person[] };
type State = Lists & {
  /** Whose lists these are; null until the API has answered. */
  me: string | null;
};

const NONE: State = { me: null, friends: [], incoming: [], sent: [] };
/** Lists newer than this aren't asked for again. */
const FRESH_MS = 15_000;

let state = NONE;
/** As the API last had them. */
let kept = NONE;
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const withPhotos = (list: Person[]) => list.map((p) => ({ ...p, photo: photoUrl(p.photo) }));
const take = (s: State) => {
  kept = { me: s.me, friends: withPhotos(s.friends), incoming: withPhotos(s.incoming), sent: withPhotos(s.sent) };
  set(kept);
};

let asked = 0;
let loading = false;
/** Changes made so far, and those not answered yet. */
let changes = 0;
let waiting = 0;
let queue: Promise<unknown> = Promise.resolve();

async function load(again = false) {
  // Someone else logged in on this tab: theirs isn't shown meanwhile.
  const tab = tabWall()?.username;
  if (state.me && state.me !== tab) {
    set(NONE);
    asked = 0;
  }
  if (loading || waiting || (!again && Date.now() - asked < FRESH_MS)) return;
  loading = true;
  asked = Date.now();
  const before = changes;
  const answer = await api<State>("/friends");
  loading = false;
  // A change made meanwhile brings newer lists itself. Signed out, or offline: the lists stay as they are.
  if (answer.ok && before === changes) take(answer);
}

/** Show it at once, send it after those before it, then show what the API says. */
function save(username: string, shown: State, path: string, method: string): Promise<boolean> {
  changes++;
  waiting++;
  set(shown);
  const sent = queue.then(async () => {
    const answer = await api<State>(`/friends/${encodeURIComponent(username)}${path}`, method === "POST" ? {} : undefined, method);
    waiting--;
    if (!answer.ok) {
      tell(answer.message);
      if (!waiting) set(kept);
      await load(true);
    } else if (!waiting) take(answer);
    return answer.ok;
  });
  queue = sent;
  return sent;
}

/** Once every change so far has been answered. */
export const settled = () => queue;

const without = (username: string): State => {
  const drop = (list: Person[]) => list.filter((p) => p.username !== username);
  return { me: state.me, friends: drop(state.friends), incoming: drop(state.incoming), sent: drop(state.sent) };
};

/** Ask them to be friends. */
export function addFriend(p: Person) {
  const rest = without(p.username);
  return save(p.username, { ...rest, sent: [p, ...rest.sent] }, "", "POST");
}
export function acceptFriend(p: Person) {
  const rest = without(p.username);
  return save(p.username, { ...rest, friends: [p, ...rest.friends] }, "/accept", "POST");
}
/** Unfriend, decline, or take a request back. */
export const removeFriend = (username: string) => save(username, without(username), "", "DELETE");

/** Your friends and requests. `me` is null until the API has answered. */
export function useFriends(): State {
  const now = useSyncExternalStore(
    subscribe,
    () => state,
    () => NONE,
  );
  useEffect(() => {
    load();
    // Back on this tab: someone may have asked, or accepted, since.
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return now;
}

/** You and this person: friends, a request either way, or neither. Null while it isn't known. */
export function useFriendship(username: string): Friendship | null {
  const { me, friends, incoming, sent } = useFriends();
  const has = (list: Person[]) => list.some((p) => p.username === username);
  if (!me) return null;
  return has(friends) ? "friends" : has(sent) ? "sent" : has(incoming) ? "incoming" : "none";
}
