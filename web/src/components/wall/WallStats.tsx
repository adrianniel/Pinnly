"use client";

import { useEffect, useState } from "react";
import { Avatar } from "./Avatar";
import { useFriends } from "./friends";
import { sizeText } from "./model";
import { usePinned, type Account } from "./account";
import type { NewWall } from "../newWall";
import { local } from "../storage";

/*
 * A wall's live numbers: how many people are on it right now (you included)
 * and how many visits it has had in all. No server yet: sample numbers, the
 * same for a wall each time (from its username), and "here now" drifts a
 * little now and then, as it will live. The backend will count real visits
 * and who's viewing.
 */

/** A small steady number from a username, for the sample counts. */
const seed = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function useWallStats(username: string) {
  const h = seed(username);
  /** People on the wall now, you included. */
  const [here, setHere] = useState(1 + (h % 4));
  const [visits, setVisits] = useState(120 + (h % 2400));
  const [today, setToday] = useState(1 + (h % 18));

  useEffect(() => {
    const id = window.setInterval(() => {
      const step = Math.random() < 0.5 ? -1 : 1;
      setHere((n) => Math.min(9, Math.max(1, n + step)));
      // Someone new came by.
      if (step > 0) {
        setVisits((v) => v + 1);
        setToday((v) => v + 1);
      }
    }, 9000);
    return () => clearInterval(id);
  }, []);

  return { here, visits, today };
}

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
            {visits.toLocaleString("en-US")}
            <small> · {today} today</small>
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
