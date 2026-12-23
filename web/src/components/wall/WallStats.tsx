"use client";

import { useEffect, useState } from "react";
import { Avatar } from "./Avatar";
import { useFriends } from "./friends";
import { sizeText } from "./model";
import { usePinned, type Account } from "./account";
import type { NewWall } from "../newWall";
import { api } from "../api";
import { local } from "../storage";

/*
 * A wall's live numbers: how many people are on it right now (you included)
 * and how many visits it has had in all. While the page shows, it tells the
 * API it's here every little while, and gets the numbers back; hidden or
 * closed, it says it's gone.
 */
const EVERY = 25_000;

/** A random id for this browser, so a visit is counted once without an account. */
const BROWSER = "pinnly:visitor";
let browserId = "";
function visitor() {
  browserId ||= local.get(BROWSER) ?? "";
  if (!/^[\w-]{16,40}$/.test(browserId)) {
    browserId = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    local.set(BROWSER, browserId);
  }
  return browserId;
}

type Stats = {
  /** People on the wall now, you included. */
  here: number;
  /** Null until they're known, and on a wall that's shut to you. */
  visits: number | null;
  /** Only told to the wall's owner. */
  today: number | null;
};

export function useWallStats(username: string): Stats {
  const [stats, setStats] = useState<Stats>({ here: 1, visits: null, today: null });
  useEffect(() => {
    let live = true;
    const path = `/walls/${encodeURIComponent(username)}/here`;
    const say = async () => {
      if (document.hidden) return;
      const answer = await api<Stats>(path, { id: visitor() });
      // One that didn't get through leaves the numbers as they were.
      if (live && answer.ok) setStats({ here: answer.here, visits: answer.visits, today: answer.today });
    };
    // A beacon still goes out while the page closes.
    const leave = () => void navigator.sendBeacon?.(`/api${path}`, new Blob([JSON.stringify({ id: visitor(), gone: true })], { type: "application/json" }));
    const turn = () => (document.hidden ? leave() : void say());
    void say();
    const timer = window.setInterval(say, EVERY);
    document.addEventListener("visibilitychange", turn);
    window.addEventListener("pagehide", leave);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", turn);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [username]);
  return stats;
}

/** "–" until it's known. */
export const visitsText = (visits: number | null) => visits?.toLocaleString("en-US") ?? "–";

export const hereText = (here: number) => (here === 1 ? "Just you here now" : `${here} people here now, you included`);

/** Whether your own wall's summary note was last hidden. */
const MINE_TUCKED = "pinnly:my-info-hidden";

/*
 * On your own wall: the same pinned note visitors see, but about you. Who's
 * here now, the visits, and where your wall stands: notes, friends, plan,
 * who can pin. Hidden with "Hide", it waits at the edge as a tab.
 */
export function MyWallInfo({
  wall,
  account,
  photo,
  notes,
  waiting,
  hidden,
}: {
  wall: NewWall;
  account: Account;
  photo: string | null;
  notes: number;
  waiting: number;
  /** Out of the way for now (editing, the tour). */
  hidden: boolean;
}) {
  const { here, visits, today } = useWallStats(wall.username);
  const pinned = usePinned() ?? [];
  const { friends, incoming } = useFriends();
  const walls = new Set(pinned.map((p) => p.wall)).size;
  const [tucked, setTucked] = useState(false);
  // As you last left it; on a phone, hidden to start with, to keep the screen clear.
  useEffect(() => {
    const kept = local.get(MINE_TUCKED);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setTucked(kept ? kept === "1" : window.innerWidth < 640);
  }, []);
  const tuck = (on: boolean) => {
    setTucked(on);
    local.set(MINE_TUCKED, on ? "1" : "0");
  };
  const out = tucked || hidden;
  const person = { name: wall.name, username: wall.username, photo };
  const first = wall.name.split(" ")[0] || wall.username;

  return (
    <aside className={`wall-info is-mine ${out ? "is-tucked" : ""} ${hidden ? "is-away" : ""}`} aria-label="Your wall at a glance">
      <button
        type="button"
        className="wall-info-tab"
        aria-label="Show your wall at a glance"
        aria-expanded={false}
        aria-hidden={!out}
        tabIndex={out && !hidden ? 0 : -1}
        onClick={() => tuck(false)}
      >
        <Avatar person={person} size={30} />
        <span className="wall-info-live" aria-hidden>
          {here}
        </span>
      </button>
      <button type="button" className="wall-info-hide" aria-expanded aria-hidden={out} tabIndex={out ? -1 : 0} onClick={() => tuck(true)}>
        Hide ‹
      </button>
      <p className="wall-info-kicker">Your wall</p>
      <div className="flex items-center gap-2.5">
        <Avatar person={person} size={38} />
        <div className="min-w-0">
          <h2 className="truncate font-display text-base leading-tight font-bold tracking-tight">{first}&apos;s wall</h2>
          <p className="truncate text-xs text-ink-soft">@{wall.username}</p>
        </div>
      </div>
      <p className="wall-info-here" aria-live="polite">
        <i aria-hidden />
        {hereText(here)}
      </p>
      <dl className="wall-info-list">
        <div>
          <dt>Visits</dt>
          <dd>
            {visitsText(visits)}
            {today !== null && <small> · {today.toLocaleString("en-US")} today</small>}
          </dd>
        </div>
        <div>
          <dt>On your wall</dt>
          <dd>
            {notes} {notes === 1 ? "note" : "notes"}
            {waiting > 0 && <small> · {waiting} past the border</small>}
          </dd>
        </div>
        <div>
          <dt>You pinned</dt>
          <dd>
            {pinned.length} on {walls} {walls === 1 ? "wall" : "walls"}
          </dd>
        </div>
        <div>
          <dt>Friends</dt>
          <dd>
            {friends.length}
            {incoming.length > 0 && <small> · {incoming.length} asking</small>}
          </dd>
        </div>
        <div>
          <dt>Plan</dt>
          <dd>{account.plan === "plus" ? "Wall+" : "Free"}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{sizeText(account.extensions)}</dd>
        </div>
        <div>
          <dt>Who can pin</dt>
          <dd>{account.closed ? "No one (closed)" : account.private ? "Friends only" : "Everyone"}</dd>
        </div>
      </dl>
    </aside>
  );
}
