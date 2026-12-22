"use client";

import { useCallback, useEffect, useState } from "react";
import { checkWall, loadPhoto, tabWall, type NewWall } from "../newWall";
import { DEFAULT_TOPICS, type Plan } from "./sample";
import { isRecord, local, readJSON } from "../storage";

/*
 * The signed-in account, kept in this browser until accounts are real: the
 * wall from sign-up, plus what the menu changes (bio, privacy, closing the
 * wall, the plan to preview the design with).
 */

export type Account = {
  bio: string;
  plan: Plan;
  /** Friends only: only friends see the wall and pin on it. */
  private: boolean;
  /** Closed: people can still look, but no one can pin. */
  closed: boolean;
  deletesUsed: number;
  /** The wall's topics (Wall+): the built-in ones, then any added. */
  topics: string[];
  /** Where your photo is pinned on your wall, in wall px from its middle (the default). */
  photoAt: { x: number; y: number };
};

const KEY = "pinnly:account";
const START: Account = { bio: "", plan: "free", private: false, closed: false, deletesUsed: 0, topics: [...DEFAULT_TOPICS], photoAt: { x: 0, y: 0 } };
const EVENT = "pinnly-account";

/** The saved account, field by field: anything missing or of the wrong type is the default. */
const read = (): Account => {
  const v = readJSON(local, KEY);
  const s = isRecord(v) ? v : {};
  const at = s.photoAt;
  return {
    bio: typeof s.bio === "string" ? s.bio : START.bio,
    plan: s.plan === "plus" ? "plus" : "free",
    private: typeof s.private === "boolean" ? s.private : START.private,
    closed: typeof s.closed === "boolean" ? s.closed : START.closed,
    deletesUsed: Number.isFinite(s.deletesUsed) ? Number(s.deletesUsed) : START.deletesUsed,
    topics: Array.isArray(s.topics) && s.topics.every((t) => typeof t === "string") ? (s.topics as string[]) : [...DEFAULT_TOPICS],
    photoAt: isRecord(at) && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: Number(at.x), y: Number(at.y) } : { ...START.photoAt },
  };
};

/** The account, and a way to change part of it: every page that uses it updates. */
export function useAccount(): [Account, (change: Partial<Account>) => void] {
  const [account, setAccount] = useState<Account>(START);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setAccount(read());
    const sync = () => setAccount(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const change = useCallback((part: Partial<Account>) => {
    local.set(KEY, JSON.stringify({ ...read(), ...part }));
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [account, change];
}

const same = (a: NewWall | null | undefined, b: NewWall | null) =>
  a === b || (!!a && !!b && a.username === b.username && a.name === b.name && a.hasPhoto === b.hasPhoto);

/** Who's signed in: the tab's wall at once, then what the API says. Undefined until either is known. */
export function useMe(): NewWall | null | undefined {
  const [me, setMe] = useState<NewWall | null | undefined>(undefined);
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
  return me;
}

/** Your photo from sign-up, at full quality, as an object URL. */
export function usePhoto(has: boolean | undefined, username: string | undefined): string | null {
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!has || !username) return;
    let url = "";
    let live = true;
    loadPhoto(username)
      .then((blob) => {
        if (!live) return;
        if (!blob) return setPhoto(null);
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [has, username]);
  // Its URL is revoked once there's no photo to show: never hand that one out.
  return has && username ? photo : null;
}
