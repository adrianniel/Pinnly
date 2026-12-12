"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useAccount, useMe, usePhoto } from "./account";
import { Avatar } from "./Avatar";
import { NoteCard } from "./NoteCard";
import { ReportSheet, ShareSheet, UpgradeSheet } from "./NoteSheets";
import { DEFAULT_TOPICS, MY_NOTES, OUTSIDE, pinnedOn, REQUESTS_IN, squares, WALL, wallBox, WALLS, insideWall, type Friendship, type OwnedWall, type WallNote } from "./sample";
import { Sheet } from "./Sheet";
import type { NoteColor } from "../heroNotes";
import { TopBar } from "./TopBar";
import { useCamera, type Point } from "./useCamera";
import { useFriendship } from "./friends";
import { snapshotWall } from "./snapshot";
import { gather, gatherZoom, OutsideDim, TopicLabel, WallButtons } from "./WallTools";
import { ZoomControls } from "./ZoomControls";

/*
 * Someone else's wall, as you visit it. Their border shows how big their
 * wall is (Free is one square; each Wall+ extension adds another). You can
 * pin inside it, or a little past it: a note out there still pins, but the
 * owner only gets to read it once they extend their wall that way. That's
 * the nudge for them to extend.
 *
 * Private walls show only to friends; closed walls can be read, not pinned.
 */

/** Past the space outside the border, the view goes this much further. */
const MARGIN = 60;

type Spot = "inside" | "outside" | "border" | "overlap";

export function VisitWall({ username }: { username: string }) {
  const router = useRouter();
  const me = useMe();
  const photo = usePhoto(me?.hasPhoto);
  const [account, setAccount] = useAccount();
  const wall = WALLS[username];

  useEffect(() => {
    if (me && me.username === username) router.replace("/wall");
  }, [me, username, router]);

  if (me === undefined) return <div className="mywall" />;
  if (!wall) return <Missing username={username} />;

  return (
    <div className="mywall is-shown">
      {me && (
        <TopBar
          me={me}
          photo={photo}
          account={account}
          setAccount={setAccount}
          noteCount={MY_NOTES.length}
          requests={REQUESTS_IN.length}
          onUpgrade={() => router.push("/wall")}
        />
      )}
      <Visit key={username} wall={wall} me={me?.username ?? null} />
    </div>
  );
}

function Visit({ wall, me }: { wall: OwnedWall; me: string | null }) {
  const signedIn = !!me;
  const [friendship, setFriendship] = useFriendship(wall.username);
  const [notes, setNotes] = useState<WallNote[]>(wall.notes);
  const [sheet, setSheet] = useState<{ kind: "share" | "report"; note: WallNote } | { kind: "compose" } | { kind: "upgrade" } | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [placing, setPlacing] = useState(false);
  const [spot, setSpot] = useState<Spot>("inside");
  const [pinned, setPinned] = useState(false);
  /** A topic whose notes are gathered round the photo, for now (Wall+ walls). */
  const [topic, setTopic] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);

  const box = wallBox(wall.extensions);
  const locked = wall.private && friendship !== "friends";
  const canPin = signedIn && !wall.closed && !locked;

  /** Where a note centred on the middle of the screen would go. */
  const check = (c: Point): Spot => {
    const ghost = ghostRef.current;
    if (!ghost) return "inside";
    const r = ghost.getBoundingClientRect();
    // The note is drawn at the wall's zoom: its size in wall px.
    const w = r.width / 2 / zoomRef.current;
    const h = r.height / 2 / zoomRef.current;
    const corners = [
      [c.x - w, c.y - h],
      [c.x + w, c.y - h],
      [c.x - w, c.y + h],
      [c.x + w, c.y + h],
    ];
    const ins = corners.filter(([x, y]) => insideWall(wall.extensions, x, y)).length;
    const hit = [...document.querySelectorAll(".pnote:not(.is-ghost), .visit-center > *")].some((o) => {
      const k = o.getBoundingClientRect();
      return r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top;
    });
    if (hit) return "overlap";
    if (ins === 4) return "inside";
    return ins > 0 ? "border" : "outside";
  };

  const placingRef = useRef(false);
  useEffect(() => {
    placingRef.current = placing;
  }, [placing]);

  const { frameRef, canvasRef, camRef, zoomRef, zoom, glide, zoomBy, home, fit } = useCamera({
    enabled: !locked,
    // Placing, the note sits in the middle of the screen, and goes only inside the wall.
    box: () => {
      const out = placingRef.current ? MARGIN : OUTSIDE + MARGIN;
      return { left: box.left - out, right: box.right + out, top: box.top - out, bottom: box.bottom + out };
    },
    onMove: (c) => placingRef.current && setSpot(check(c)),
  });

  // A topic picked: its notes gather round the photo; the view comes to see them.
  useEffect(() => {
    if (topic) glide({ x: 0, y: -20 }, undefined, 650, gatherZoom());
    // Only when the topic changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);

  // From "My pinned notes": ?note=… goes to that note and opens it.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("note");
    const n = id && wall.notes.find((x) => x.id === id);
    if (!n) return;
    const t = window.setTimeout(() => glide({ x: n.x, y: n.y }, () => document.querySelector<HTMLElement>(`[data-note="${n.id}"]`)?.focus(), 700), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startPlacing = () => {
    setSheet(null);
    setPinned(false);
    setPlacing(true);
    placingRef.current = true;
    window.setTimeout(() => setSpot(check(camRef.current)), 30);
  };

  const pin = () => {
    const c = camRef.current;
    const s = check(c);
    if (s !== "inside") return setSpot(s);
    const note: WallNote = {
      id: `mine-${Date.now()}`,
      message: draft.message.trim(),
      from: draft.sign === "anonymous" ? null : me,
      name: draft.sign === "name" ? draft.name.trim() : undefined,
      hint: draft.sign === "anonymous" && draft.hint.trim() ? draft.hint.trim() : undefined,
      topic: draft.topic || undefined,
      color: draft.color,
      x: Math.round(c.x),
      y: Math.round(c.y),
      tilt: Math.round((Math.random() * 5 - 2.5) * 10) / 10,
      mine: true,
      ago: 0,
    };
    setNotes((list) => [...list, note]);
    setPlacing(false);
    placingRef.current = false;
    setPinned(true);
    setDraft(BLANK);
    // The view stays where you pinned it, if it can.
    glide(c, undefined, 300);
  };

  const info = <WallInfo wall={wall} notes={notes} friendship={friendship} setFriendship={setFriendship} signedIn={signedIn} tucked={placing} />;

  if (locked) {
    return (
      <div className="mywall-frame grid place-items-center p-6">
        {info}
        <div className="join-card max-w-sm text-center">
          <div className="flex justify-center">
            <Avatar person={wall} size={84} />
          </div>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight">{wall.name}</h1>
          <p className="text-ink-soft">@{wall.username}</p>
          <p className="mt-4">
            <b>This wall is for friends.</b> Only @{wall.username}&apos;s friends can see it and pin notes on it.
          </p>
          <div className="mt-5 flex justify-center">
            <FriendButton state={friendship} onChange={setFriendship} />
          </div>
        </div>
      </div>
    );
  }

  const isOutside = (n: WallNote) => !insideWall(wall.extensions, n.x, n.y);
  const hasTopics = wall.plan === "plus";
  const only = hasTopics && !placing ? topic : null;
  const topicCounts: Record<string, number> = {};
  for (const n of notes) if (n.topic) topicCounts[n.topic] = (topicCounts[n.topic] ?? 0) + 1;
  const gathered = gather(notes, only);

  return (
    <>
      {info}
      <div ref={frameRef} className={`mywall-frame ${placing ? "is-placing" : ""}`}>
        <main ref={canvasRef} className="mywall-canvas" aria-label={`@${wall.username}'s wall`}>
          <OutsideDim squares={squares(wall.extensions)} zoom={zoom} />
          <Border wall={wall} />
          {only && <TopicLabel topic={only} count={topicCounts[only] ?? 0} onClear={() => setTopic(null)} />}
          {placing && (
            <div
              className="visit-outside"
              style={{ left: box.left - OUTSIDE, top: box.top - OUTSIDE, width: box.right - box.left + OUTSIDE * 2, height: box.bottom - box.top + OUTSIDE * 2 }}
              aria-hidden
            >
              <span>Outside @{wall.username}&apos;s wall: notes can&apos;t go here</span>
            </div>
          )}

          {notes.map((n) => {
            const out = isOutside(n);
            return (
              <NoteCard
                key={n.id}
                note={gathered.has(n.id) ? { ...n, ...gathered.get(n.id) } : n}
                away={!!only && !gathered.has(n.id)}
                viewer="visitor"
                plan={wall.plan}
                owner={wall.username}
                me={me}
                waiting={out}
                sealed={out && !n.mine}
                onShare={(note) => setSheet({ kind: "share", note })}
                onReport={(note) => setSheet({ kind: "report", note })}
              />
            );
          })}

          <div className="visit-center">
            <figure className="mywall-photo">
              <div className="mywall-photo-img" style={{ background: wall.tint, color: "var(--color-ink)" }}>
                <span aria-hidden>{wall.name.charAt(0)}</span>
              </div>
              <figcaption className="mywall-handle font-display text-lg font-bold tracking-tight">@{wall.username}</figcaption>
            </figure>
            <h1 className="mywall-plate font-display text-2xl font-bold tracking-tight">{wall.name}</h1>
            {wall.bio && <p className="mywall-plate is-bio">{wall.bio}</p>}
            {signedIn && (
              <div className="mt-3">
                <FriendButton state={friendship} onChange={setFriendship} />
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Placing: the note sits in the middle of the screen; move the wall under it. */}
      {placing && (
        <>
          <div className="visit-ghost-wrap" style={{ scale: zoom }} aria-hidden>
            <div ref={ghostRef} className={`pnote wall-note wall-note-${draft.color} is-ghost is-${spot}`} style={{ "--tilt": "-1deg" } as CSSProperties}>
              <blockquote>{draft.message}</blockquote>
              <figcaption>— {draft.sign === "anonymous" ? "Anonymous" : draft.sign === "name" ? draft.name.trim() : "You"}</figcaption>
            </div>
          </div>
          <div className="placebar no-drag" role="status">
            <p className={`placebar-spot is-${spot}`}>{SPOT_TEXT[spot](wall.username)}</p>
            <div className="flex items-center gap-3">
              <button type="button" className="join-link" onClick={() => {
                setPlacing(false);
                placingRef.current = false;
                setSheet({ kind: "compose" });
              }}>
                Back
              </button>
              <button type="button" className="join-submit" disabled={spot !== "inside"} onClick={pin}>
                Pin it here
              </button>
            </div>
          </div>
        </>
      )}

      <WallButtons
        hidden={placing}
        topics={hasTopics ? DEFAULT_TOPICS : undefined}
        counts={topicCounts}
        topic={only}
        onTopic={setTopic}
        onSnapshot={() =>
          snapshotWall({
            canvas: canvasRef.current as HTMLElement,
            zoom: zoomRef.current,
            squares: squares(wall.extensions),
            name: wall.name,
            username: wall.username,
            plus: wall.plan === "plus",
            noteCount: only ? (topicCounts[only] ?? 0) : notes.length,
            topic: only,
          })
        }
      />
      <ZoomControls zoom={zoom} onIn={() => zoomBy(1.25)} onOut={() => zoomBy(1 / 1.25)} onHome={home} onFit={fit} />

      {!placing && (
        <div className="visit-cta no-drag">
          {pinned && (
            <p className="join-note visit-pinned" role="status">
              Pinned! @{wall.username} will see it on their wall.
            </p>
          )}
          {wall.closed ? (
            <p className="editbar is-quiet is-static">@{wall.username} closed their wall to new notes. You can still read it.</p>
          ) : signedIn ? (
            <button type="button" className="join-submit visit-pin" onClick={() => setSheet({ kind: "compose" })}>
              Pin a note
            </button>
          ) : (
            <Link href="/#join" className="join-submit visit-pin">
              Make a wall to pin a note
            </Link>
          )}
        </div>
      )}

      {sheet?.kind === "compose" && canPin && (
        <Compose wall={wall} me={me} draft={draft} setDraft={setDraft} onNext={startPlacing} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === "share" && <ShareSheet note={sheet.note} owner={wall.username} plan={wall.plan} ownWall={false} onClose={() => setSheet(null)} />}
      {sheet?.kind === "report" && <ReportSheet onClose={() => setSheet(null)} />}
      {sheet?.kind === "upgrade" && <UpgradeSheet waiting={{}} onClose={() => setSheet(null)} />}
    </>
  );
}

const SPOT_TEXT: Record<Spot, (u: string) => string> = {
  inside: (u) => `On @${u}'s wall. Move the wall to choose a spot.`,
  outside: (u) => `Outside @${u}'s wall. Notes only go inside it.`,
  border: (u) => `It's on the border. Move it inside @${u}'s wall.`,
  overlap: () => "Something's already there. Notes can't overlap.",
};

/** Their wall's border: each square dashed, with no line where two squares meet. */
function Border({ wall }: { wall: OwnedWall }) {
  const sq = squares(wall.extensions);
  const has = (gx: number, gy: number) => sq.some((s) => s.gx === gx && s.gy === gy);
  return (
    <>
      {sq.map(({ gx, gy }, i) => (
        <div
          key={`${gx},${gy}`}
          className="visit-edge"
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
              {wall.plan === "plus" ? `Wall+ · ${sq.length} × 1,200 × 1,200 px` : "Free wall · 1,200 × 1,200 px"}
            </span>
          )}
        </div>
      ))}
    </>
  );
}

/**
 * On someone else's wall: a small note under the Pinnly name, out from the
 * left, saying whose wall this is, with Add friend and the wall's details.
 * Tuck it away to a tab at the edge; on a phone it tucks itself after a bit.
 */
function WallInfo({
  wall,
  notes,
  friendship,
  setFriendship,
  signedIn,
  tucked: forced,
}: {
  wall: OwnedWall;
  notes: WallNote[];
  friendship: Friendship;
  setFriendship: (s: Friendship) => void;
  signedIn: boolean;
  tucked: boolean;
}) {
  const [tucked, setTucked] = useState(false);
  /** People on this wall right now, you included. Sample: drifts a little, as a live count would. */
  const [here, setHere] = useState(() => 2 + (wall.username.length % 4));
  // Hidden or shown, as you last left it; on a phone, hidden to start with, to keep the screen clear.
  useEffect(() => {
    const kept = localStorage.getItem(INFO_TUCKED);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setTucked(kept ? kept === "1" : window.innerWidth < 640);
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => setHere((n) => Math.max(1, n + (Math.random() < 0.5 ? -1 : 1))), 7000);
    return () => clearInterval(t);
  }, []);
  const tuck = (on: boolean) => {
    setTucked(on);
    localStorage.setItem(INFO_TUCKED, on ? "1" : "0");
  };

  const inside = notes.filter((n) => insideWall(wall.extensions, n.x, n.y)).length;
  const waiting = notes.length - inside;
  const mine = notes.filter((n) => n.mine).length;
  const b = wallBox(wall.extensions);
  const px = (n: number) => n.toLocaleString("en-US");
  const first = wall.name.split(" ")[0];
  const out = tucked || forced;

  return (
    <aside className={`wall-info ${out ? "is-tucked" : ""}`} aria-label={`About @${wall.username}'s wall`}>
      {/* Both always there, crossfading as the note slides. */}
      <button
        type="button"
        className="wall-info-tab"
        aria-label={`Show @${wall.username}'s wall details`}
        aria-expanded={false}
        aria-hidden={!out}
        tabIndex={out ? 0 : -1}
        onClick={() => tuck(false)}
      >
        <Avatar person={wall} size={30} />
        <span className="wall-info-live" aria-hidden>
          {here}
        </span>
      </button>
      <button type="button" className="wall-info-hide" aria-expanded aria-hidden={out} tabIndex={out ? -1 : 0} onClick={() => tuck(true)}>
        Hide ‹
      </button>
      <p className="wall-info-kicker">You&apos;re on</p>
      <div className="flex items-center gap-2.5">
        <Avatar person={wall} size={38} />
        <div className="min-w-0">
          <h2 className="truncate font-display text-base leading-tight font-bold tracking-tight">{first}&apos;s wall</h2>
          <p className="truncate text-xs text-ink-soft">@{wall.username}</p>
        </div>
      </div>
      {signedIn && friendship !== "friends" && (
        <div className="mt-3">
          <FriendButton state={friendship} onChange={setFriendship} />
        </div>
      )}
      <p className="wall-info-here" aria-live="polite">
        <i aria-hidden />
        {here === 1 ? "Just you here now" : `${here} people here now, you included`}
      </p>
      <dl className="wall-info-list">
        <div>
          <dt>Made</dt>
          <dd>{pinnedOn(wall.since)}</dd>
        </div>
        <div>
          <dt>Notes</dt>
          <dd>
            {inside}
            {waiting > 0 && <small> · {waiting} past the border</small>}
          </dd>
        </div>
        {mine > 0 && (
          <div>
            <dt>Yours here</dt>
            <dd>{mine}</dd>
          </div>
        )}
        <div>
          <dt>Plan</dt>
          <dd>{wall.plan === "plus" ? `Wall+ · ${wall.extensions.length} extension${wall.extensions.length === 1 ? "" : "s"}` : "Free"}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>
            {px(b.right - b.left)} × {px(b.bottom - b.top)} px
          </dd>
        </div>
        <div>
          <dt>Who can pin</dt>
          <dd>{wall.closed ? "No one (closed)" : wall.private ? "Friends only" : "Everyone"}</dd>
        </div>
        {friendship === "friends" && (
          <div>
            <dt>You two</dt>
            <dd>Friends</dd>
          </div>
        )}
      </dl>
    </aside>
  );
}

/** Whether the wall details note was last hidden. */
const INFO_TUCKED = "pinnly:wall-info-hidden";

function FriendButton({ state, onChange }: { state: Friendship; onChange: (s: Friendship) => void }) {
  if (state === "friends")
    return (
      <span className="pill is-quiet" aria-label="You're friends">
        ✓ Friends
      </span>
    );
  if (state === "sent")
    return (
      <button type="button" className="pill is-quiet" onClick={() => onChange("none")}>
        Requested · cancel
      </button>
    );
  if (state === "incoming")
    return (
      <button type="button" className="pill is-ember" onClick={() => onChange("friends")}>
        Accept friend request
      </button>
    );
  return (
    <button type="button" className="pill" onClick={() => onChange("sent")}>
      + Add friend
    </button>
  );
}

/** How a note is signed: your account (your name links to your wall), another name, or no name. */
type Sign = "account" | "name" | "anonymous";
type Draft = { message: string; color: NoteColor; sign: Sign; name: string; hint: string; topic: string };
const BLANK: Draft = { message: "", color: "butter", sign: "account", name: "", hint: "", topic: "" };
const COLORS: NoteColor[] = ["butter", "paper", "kraft", "ink"];

/** Writing the note: words, paper, anonymous or not. Then you choose where it goes. */
function Compose({ wall, me, draft, setDraft, onNext, onClose }: { wall: OwnedWall; me: string | null; draft: Draft; setDraft: (d: Draft) => void; onNext: () => void; onClose: () => void }) {
  const set = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const ok = draft.message.trim().length >= 2 && (draft.sign !== "name" || draft.name.trim().length > 0);
  return (
    <Sheet title={`Pin a note for @${wall.username}`} onClose={onClose} wide>
      <p className="join-label">For @{wall.username}</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Pin a note</h2>
      <div className="compose mt-4">
        <div className={`compose-paper wall-note-${draft.color}`}>
          <textarea
            value={draft.message}
            maxLength={200}
            rows={5}
            autoFocus
            placeholder={`Say something nice to ${wall.name.split(" ")[0]}…`}
            onChange={(e) => set({ message: e.target.value })}
            aria-label="Your note"
          />
          <span className="compose-count">{draft.message.length}/200</span>
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <p className="join-label">Paper</p>
            <div className="compose-colors mt-2" role="radiogroup" aria-label="Paper colour">
              {COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={draft.color === c} aria-label={c} className={`wall-note-${c}`} onClick={() => set({ color: c })} />
              ))}
            </div>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="join-label">Sign it as</legend>
            <label className="menu-choice mt-2">
              <input type="radio" name="sign" checked={draft.sign === "account"} onChange={() => set({ sign: "account" })} />
              <span>
                <b>@{me}</b>
                <small>Your name links to your wall, so they can visit and add you.</small>
              </span>
            </label>
            <label className="menu-choice">
              <input type="radio" name="sign" checked={draft.sign === "name"} onChange={() => set({ sign: "name" })} />
              <span>
                <b>Another name</b>
                <small>Shown as you write it, not linked to your account.</small>
              </span>
            </label>
            {draft.sign === "name" && (
              <span className="join-input">
                <input value={draft.name} maxLength={30} autoFocus placeholder="your seatmate" aria-label="Name to sign with" onChange={(e) => set({ name: e.target.value })} />
              </span>
            )}
            <label className="menu-choice">
              <input type="radio" name="sign" checked={draft.sign === "anonymous"} onChange={() => set({ sign: "anonymous" })} />
              <span>
                <b>Anonymous</b>
                <small>Your name stays hidden. @{wall.username} can still pay to reveal who pinned it.</small>
              </span>
            </label>
          </fieldset>
          {draft.sign === "anonymous" && (
            <label className="join-field">
              <span className="join-label">Leave a hint? (optional)</span>
              <span className="join-input">
                <input value={draft.hint} maxLength={60} placeholder="we met at the org fair" onChange={(e) => set({ hint: e.target.value })} />
              </span>
              <span className="join-hint">Wall+ owners can see your hint.</span>
            </label>
          )}
          {wall.plan === "plus" && (
            <label className="join-field">
              <span className="join-label">Topic</span>
              <select className="compose-topic" value={draft.topic} onChange={(e) => set({ topic: e.target.value })}>
                <option value="">No topic</option>
                {DEFAULT_TOPICS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <button type="button" className="join-submit self-start" disabled={!ok} onClick={onNext}>
            Choose a spot →
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function Missing({ username }: { username: string }) {
  return (
    <div className="mywall grid place-items-center p-6">
      <div className="join-card max-w-sm text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight">No wall called @{username}</h1>
        <p className="mt-2 text-ink-soft">Check the spelling, or find them by name.</p>
        <Link href="/wall" className="join-submit mt-5 inline-block">
          Back to my wall
        </Link>
      </div>
    </div>
  );
}
