"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, photoUrl, type Answer, type ApiUser } from "../api";
import { checkWall, enter, movePhotoSource, savePhotoSource, signIn, tabWall, type NewWall, type PhotoSource } from "../newWall";
import { tell } from "./Notice";
import { DEFAULT_TOPICS, type PinnedByMe, type Plan, type Side, type WallNote } from "./model";

/*
 * Your own wall, shared by everything on the page that shows it: its settings
 * and its notes. The API keeps it. A change shows at once and is sent in the
 * background, one at a time in order; if one doesn't go through, a note says
 * so and the wall goes back to how the API has it.
 */

export type Account = {
  bio: string;
  plan: Plan;
  /** The squares added to it, each past the last on its side. */
  extensions: Side[];
  /** Friends' rewards used already. */
  claimed: ("extension" | "reveal")[];
  /** Friends only: only friends see the wall and pin on it. */
  private: boolean;
  /** Closed: people can still look, but no one can pin. */
  closed: boolean;
  /** Closed by the team, till then (epoch ms; null: until they open it). */
  teamClosed: { until: number | null } | null;
  deletesUsed: number;
  /** The wall's topics (Wall+): the built-in ones, then any added. */
  topics: string[];
  /** Where your photo is pinned on your wall, in wall px from its middle (the default). */
  photoAt: { x: number; y: number };
};

type Mine = {
  /** Who it belongs to; null until the API has answered. */
  me: NewWall | null;
  account: Account;
  notes: WallNote[];
};

/** A note as the API tells it. */
export type ApiNote = WallNote;
type ApiMine = { wall: Account & NewWall; notes: ApiNote[] };

const START: Mine = {
  me: null,
  account: { bio: "", plan: "free", extensions: [], claimed: [], private: false, closed: false, teamClosed: null, deletesUsed: 0, topics: [...DEFAULT_TOPICS], photoAt: { x: 0, y: 0 } },
  notes: [],
};

let mine = START;
const listeners = new Set<() => void>();
const set = (next: Mine) => {
  mine = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));
export const toNote = (n: ApiNote): WallNote => ({ ...n, fromPhoto: photoUrl(n.fromPhoto) ?? undefined, revealed: n.revealed && { ...n.revealed, photo: photoUrl(n.revealed.photo) ?? undefined } });

const same = (a: NewWall | null | undefined, b: NewWall | null | undefined) =>
  a === b || (!!a && !!b && a.username === b.username && a.name === b.name && a.photo === b.photo);

/** The API's word on the whole wall. */
function take({ wall, notes }: ApiMine) {
  const { name, username, photo, ...account } = wall;
  const me = { name, username, photo };
  signIn(me);
  set({ me: same(mine.me, me) ? mine.me : me, account, notes: notes.map(toNote) });
}

let loading: Promise<void> | null = null;
/** Get the wall from the API (once, however many ask). */
export function loadMine(): Promise<void> {
  // Someone else logged in on this tab: theirs isn't shown meanwhile.
  if (mine.me && mine.me.username !== tabWall()?.username) set(START);
  const before = changes;
  loading ??= api<ApiMine>("/wall").then((answer) => {
    loading = null;
    // A change made meanwhile brings the wall back itself, newer than this.
    if (answer.ok && before === changes) take(answer);
    else if (!answer.ok && answer.error !== "signed_out") tell(answer.message);
  });
  return loading;
}

/** The wall as it is from now on: an answer already on its way may be from before. */
export async function reloadMine(): Promise<WallNote[]> {
  await loading;
  await queue;
  await loadMine();
  return mine.notes;
}

/** Changes sent or about to be. */
let waiting = 0;
/** Changes made so far. */
let changes = 0;
let queue: Promise<unknown> = Promise.resolve();
/** Send a change, after those before it. The answer is the wall as it is now; true if it went through. */
function save(path: string, body?: object, method = "PATCH"): Promise<boolean> {
  waiting++;
  changes++;
  const sent = queue.then(async () => {
    const answer = await api<ApiMine>(path, body, method);
    waiting--;
    if (!answer.ok) {
      tell(answer.message);
      await loadMine();
      // Without the API there's nothing to go back to; the next change tries again.
    } else if (!waiting) take(answer);
    return answer.ok;
  });
  queue = sent;
  return sent;
}

/** Show a change to the notes at once, while it's being sent. */
const showNotes = (change: (notes: WallNote[]) => WallNote[]) => set({ ...mine, notes: change(mine.notes) });
const showNote = (id: string, part: Partial<WallNote>) => showNotes((list) => list.map((n) => (n.id === id ? { ...n, ...part } : n)));

export type Places = Map<string, { x: number; y: number }>;

/** Move notes, and your photo with them: all of it is kept, or none. */
export function moveOnWall(places: Places, photoAt?: { x: number; y: number }) {
  set({
    ...mine,
    account: photoAt ? { ...mine.account, photoAt } : mine.account,
    notes: mine.notes.map((n) => (places.has(n.id) ? { ...n, ...places.get(n.id) } : n)),
  });
  return save("/wall/layout", { photo: photoAt, notes: [...places].map(([id, p]) => ({ id, ...p })) }, "PUT");
}

export function reactTo(id: string, reaction: string | null) {
  showNote(id, { reaction: reaction ?? undefined });
  return save(`/wall/notes/${id}`, { reaction });
}

export function fileUnder(id: string, topic: string | null) {
  showNote(id, { topic: topic ?? undefined });
  return save(`/wall/notes/${id}`, { topic });
}

export function deleteNote(id: string) {
  showNotes((list) => list.filter((n) => n.id !== id));
  return save(`/wall/notes/${id}`, undefined, "DELETE");
}

/** Put a new photo on your wall. What it was cut from stays on this device, to frame it again. */
export async function changePhoto(photo: Blob, source: PhotoSource | null): Promise<boolean> {
  const answer = await putPhoto(photo);
  if (!answer.ok) {
    tell(answer.message);
    return false;
  }
  const me = mine.me ?? tabWall();
  if (!me) return false;
  await savePhotoSource(me.username, source && { ...source, of: answer.photo }).catch(() => undefined);
  signIn({ ...me, photo: answer.photo });
  set({ ...mine, me: { ...me, photo: answer.photo } });
  return true;
}
export const putPhoto = (photo: Blob): Promise<Answer<{ photo: string }>> => api<{ photo: string }>("/wall/photo", photo, "PUT");

/** Usernames this account has had on this page: a page may still hold an older one. */
const names = new Set<string>();
/** Whether both are the same account, renamed or not. */
export const sameAccount = (a: string | undefined, b: string | undefined) => a === b || (!!a && !!b && names.has(a) && names.has(b));

/** Take another username. Everything that shows it changes at once. */
export async function changeUsername(username: string): Promise<Answer<{ user: ApiUser }>> {
  const before = mine.me ?? tabWall();
  const answer = await api<{ user: ApiUser }>("/auth/username", { username }, "PATCH");
  if (!answer.ok) return answer;
  if (before) await movePhotoSource(before.username, answer.user.username).catch(() => undefined);
  names.add(before?.username ?? "").add(answer.user.username);
  const me = enter(answer.user);
  if (mine.me) set({ ...mine, me });
  else void loadMine();
  return answer;
}

/** What the menu may change. */
export type AccountChange = Partial<Pick<Account, "bio" | "private" | "closed" | "topics">> & { name?: string };

/** Change your wall's settings; true once the API has kept it. */
export async function changeAccount({ topics, name, ...part }: AccountChange): Promise<boolean> {
  const had = mine.account.topics;
  set({
    me: name && mine.me ? { ...mine.me, name } : mine.me,
    account: { ...mine.account, ...part, ...(topics && { topics }) },
    // A topic taken away leaves its notes without one.
    notes: topics ? mine.notes.map((n) => (n.topic && !topics.includes(n.topic) ? { ...n, topic: undefined } : n)) : mine.notes,
  });
  const jobs: Promise<boolean>[] = [];
  if (topics) {
    for (const t of topics) if (!had.includes(t)) jobs.push(save("/wall/topics", { name: t }, "POST"));
    for (const t of had) if (!topics.includes(t)) jobs.push(save(`/wall/topics/${encodeURIComponent(t)}`, undefined, "DELETE"));
  }
  const rest = { ...part, ...(name !== undefined && { name }) };
  if (Object.keys(rest).length) jobs.push(save("/wall", rest));
  return (await Promise.all(jobs)).every(Boolean);
}

/** Your wall. `me` is null until the API has answered. */
export function useMine(): Mine {
  const state = useSyncExternalStore(
    subscribe,
    () => mine,
    () => START,
  );
  useEffect(() => void loadMine(), []);
  return state;
}

/** Your wall's settings, and a way to change them: every page that uses them updates. */
export function useAccount(): [Account, (change: AccountChange) => Promise<boolean>] {
  return [useMine().account, changeAccount];
}

/** Who's signed in: the tab's wall at once, then what the API says. Undefined until either is known. */
export function useMe(): NewWall | null | undefined {
  const [me, setMe] = useState<NewWall | null | undefined>(undefined);
  const { me: now } = useMine();
  useEffect(() => {
    let live = true;
    const kept = tabWall();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only after mount
    if (kept) setMe(kept);
    checkWall().then((wall) => {
      if (live) setMe((was) => (same(was, wall) ? was : wall));
    });
    return () => {
      live = false;
    };
  }, []);
  // A new name, username or photo shows as soon as it's changed.
  return me && now && sameAccount(now.username, me.username) ? now : me;
}

/** The notes you pinned on other walls; null while they load. */
export function usePinned(): PinnedByMe[] | null {
  const [list, setList] = useState<PinnedByMe[] | null>(null);
  const load = useCallback(async () => {
    const answer = await api<{ notes: (Omit<PinnedByMe, "ago"> & { pinnedAt: string })[] }>("/wall/pinned");
    return answer.ok ? answer.notes.map((n) => ({ ...n, ago: daysSince(n.pinnedAt) })) : [];
  }, []);
  useEffect(() => {
    let live = true;
    load().then((notes) => live && setList(notes));
    return () => {
      live = false;
    };
  }, [load]);
  return list;
}
