"use client";

import { useEffect, useRef, useState } from "react";
import { LockIcon } from "./LockIcon";
import { sizeText, squares as squaresOf, type Side, type WallNote } from "./model";

/*
 * What both walls (your own and someone else's) share beyond the camera:
 * the dark past the border when zoomed out, gathering one topic's notes
 * round the photo, and the buttons for topics and a snapshot.
 */

/** Wall px. */
const WALL = 1200;

/**
 * Past the wall's squares, the board darkens as you zoom out, so the wall's
 * own shape stands out: none at 90% and up, most at the farthest out.
 */
export function OutsideDim({ squares, zoom }: { squares: { gx: number; gy: number }[]; zoom: number }) {
  const dim = Math.max(0, Math.min(1, (0.9 - zoom) / 0.6)) * 0.42;
  const far = 40000;
  // The whole board, with a hole for each square: even-odd leaves them clear.
  const d = [`M${-far} ${-far}H${far}V${far}H${-far}Z`, ...squares.map(({ gx, gy }) => `M${gx * WALL - WALL / 2} ${gy * WALL - WALL / 2}h${WALL}v${WALL}h${-WALL}Z`)].join("");
  return (
    <svg className="outside-dim" style={{ opacity: dim }} width="1" height="1" overflow="visible" aria-hidden>
      <path d={d} fillRule="evenodd" />
    </svg>
  );
}

/** A wall's border: each square dashed, with no line where two squares meet. */
export function Border({ extensions, plan, look, note = "" }: { extensions: Side[]; plan: "free" | "plus"; look: string; note?: string }) {
  const sq = squaresOf(extensions);
  const has = (gx: number, gy: number) => sq.some((s) => s.gx === gx && s.gy === gy);
  return (
    <>
      {sq.map(({ gx, gy }, i) => (
        <div
          key={`${gx},${gy}`}
          className={look}
          style={{
            left: gx * WALL - WALL / 2,
            top: gy * WALL - WALL / 2,
            borderTopStyle: has(gx, gy - 1) ? "none" : undefined,
            borderBottomStyle: has(gx, gy + 1) ? "none" : undefined,
            borderLeftStyle: has(gx - 1, gy) ? "none" : undefined,
            borderRightStyle: has(gx + 1, gy) ? "none" : undefined,
          }}
          aria-hidden
        >
          {i === 0 && (
            <span className="mywall-edge-tag">
              {plan === "plus" ? "Wall+" : "Free wall"} · {sizeText(extensions)}
              {note}
            </span>
          )}
        </div>
      ))}
    </>
  );
}

/** Above the photo: where a topic's label sits while its notes are gathered. */
export const TOPIC_LABEL_Y = -400;

/**
 * Where a topic's notes go while it's being looked at: round the photo, in
 * pairs either side of it, a lone one under it, so the two sides balance.
 */
export function gather(notes: WallNote[], topic: string | null): Map<string, { x: number; y: number; tilt: number }> {
  const at = new Map<string, { x: number; y: number; tilt: number }>();
  if (!topic) return at;
  const mine = notes.filter((n) => n.topic === topic);
  // Rows of two, nearest first; then a column further out, as many as it takes.
  const rows = [-90, 150, -330, 390];
  const slots: { x: number; y: number }[] = [];
  for (let x = 370; slots.length < mine.length; x += 270) for (const y of rows) slots.push({ x: -x, y }, { x, y });
  const odd = mine.length % 2 === 1;
  mine.forEach((n, i) => {
    const last = odd && i === mine.length - 1;
    const s = last ? { x: 0, y: 390 } : slots[i];
    at.set(n.id, { x: s.x, y: s.y, tilt: i % 2 ? 1.5 : -1.5 });
  });
  return at;
}

/** A zoom that shows a topic's gathered notes and their label. */
export const gatherZoom = () => Math.min(1, window.innerWidth / 1150, (window.innerHeight - 120) / 1050);

/** The label over a topic's gathered notes. */
export function TopicLabel({ topic, count, onClear, at }: { topic: string; count: number; onClear: () => void; at?: { x: number; y: number } }) {
  return (
    <div className="topic-label no-drag" style={{ left: at?.x ?? 0, top: TOPIC_LABEL_Y + (at?.y ?? 0) }} role="status">
      <span className="topic-label-pin" aria-hidden />
      <b>{topic}</b>
      <small>
        {count} note{count === 1 ? "" : "s"}
      </small>
      <button type="button" className="join-link" onClick={onClear}>
        Show all
      </button>
    </div>
  );
}

/** The wall's own buttons, over its view controls: topics (Wall+) and a snapshot. */
export function WallButtons({
  topics,
  counts,
  topic,
  onTopic,
  locked,
  onUpgrade,
  onSnapshot,
  hidden,
}: {
  /** Shown only when the wall has topics; locked when it's your free wall. */
  topics?: string[];
  counts: Record<string, number>;
  topic: string | null;
  onTopic: (t: string | null) => void;
  locked?: boolean;
  onUpgrade?: () => void;
  /** Saves the picture; false when it couldn't be made. */
  onSnapshot: () => Promise<boolean>;
  hidden?: boolean;
}) {
  const [open, setOpen] = useState(false);
  /** The snapshot: being taken, just saved (a flash, a tick and a note), or failed. */
  const [snap, setSnap] = useState<"idle" | "busy" | "done" | "fail">("idle");
  const snapTimer = useRef(0);
  useEffect(() => () => clearTimeout(snapTimer.current), []);
  const busy = snap === "busy";
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={ref} className={`wall-buttons no-drag ${hidden ? "is-hidden" : ""}`}>
      {topics && (
        <button
          type="button"
          className={`wall-button ${topic ? "is-on" : ""}`}
          aria-label={locked ? "Topics, with Wall+" : "Filter by topic"}
          aria-expanded={open}
          title="Topics"
          onClick={() => (locked ? onUpgrade?.() : setOpen((o) => !o))}
        >
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
            <path d="M3 3.5h6.5l7.5 7.5-6 6-7.5-7.5z" />
            <circle cx="7" cy="7" r="1.3" fill="currentColor" />
          </svg>
          {locked && (
            <span className="wall-button-lock">
              <LockIcon />
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        className={`wall-button is-snap is-${snap}`}
        aria-label="Save a snapshot of the wall"
        title="Snapshot"
        disabled={busy}
        onClick={async () => {
          clearTimeout(snapTimer.current);
          setSnap("busy");
          const ok = await onSnapshot().catch(() => false);
          setSnap(ok ? "done" : "fail");
          snapTimer.current = window.setTimeout(() => setSnap("idle"), 2400);
        }}
      >
        {snap === "done" ? (
          <svg key="tick" className="snap-tick" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4.5 10.5l3.5 3.5 7.5-8" />
          </svg>
        ) : (
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
            <path d="M2.5 6.5h3l1.5-2h6l1.5 2h3v9h-15z" />
            <circle cx="10" cy="11" r="3" />
          </svg>
        )}
        {(snap === "done" || snap === "fail") && (
          <span className={`snap-note ${snap === "fail" ? "is-fail" : ""}`} role="status">
            {snap === "done" ? (
              <>
                <b>Snapshot saved!</b>
                <small>Check your downloads.</small>
              </>
            ) : (
              <b>Couldn&apos;t save it. Try again.</b>
            )}
          </span>
        )}
      </button>
      {/* The shutter: a quick white flash over everything as the picture is taken. */}
      {snap !== "idle" && <div className="snap-flash" aria-hidden />}

      {open && topics && (
        <div className="topic-pop" role="menu" aria-label="Topics">
          <p className="join-label">See one topic</p>
          <button type="button" role="menuitemradio" aria-checked={!topic} onClick={() => (onTopic(null), setOpen(false))}>
            <span>All notes</span>
          </button>
          {topics.map((t) => {
            const n = counts[t] ?? 0;
            return (
              <button key={t} type="button" role="menuitemradio" aria-checked={topic === t} disabled={!n} onClick={() => (onTopic(t), setOpen(false))}>
                <span>{t}</span>
                <small>{n}</small>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
