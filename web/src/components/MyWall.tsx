"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { photoUrl } from "./api";
import { ARRIVE_BRAND, checkWall, PHOTO_LOST, tabWall, WELCOME_BACK, type NewWall } from "./newWall";
import { BrandLoader } from "./BrandLoader";
import { Pako } from "./Pako";
import { PakoWings } from "./PakoWings";
import { changeAccount as setAccount, changePhoto, deleteNote, fileUnder, loadMine, moveOnWall, reactTo, reloadMine, sameAccount, useMine } from "./wall/account";
import { NoteCard } from "./wall/NoteCard";
import { DeleteSheet, ReportSheet, RevealSheet, ShareSheet, UpgradeSheet } from "./wall/NoteSheets";
import { Notice, tell } from "./wall/Notice";
import { boxInside, MY_WAITING, OUTSIDE, squares, wallBox, type WallNote } from "./wall/model";
import { addedText, backFromPaying, useFree } from "./wall/pay";
import { TopBar } from "./wall/TopBar";
import { useCamera } from "./wall/useCamera";
import { ZoomControls } from "./wall/ZoomControls";
import { MyWallInfo } from "./wall/WallStats";
import { snapshotWall } from "./wall/snapshot";
import { Border, gather, gatherZoom, OutsideDim, TopicLabel, WallButtons } from "./wall/WallTools";
import { makeRoom, type Rect, type Spot } from "./wall/makeRoom";
import { session } from "./storage";
import { Announcement } from "./wall/Announcement";
import { Price } from "./site";

/*
 * A new wall, right after sign-up. First it's put up (Pako busy, a line at a
 * time saying how far along it is), then the sheet over it lifts away and your photo
 * pins up in the middle. Then Pako offers a quick tour of it, or you skip.
 *
 * The wall drags around like the landing page's (and the portfolio pinboard),
 * and the dots go on for ever; but a free wall is 1,200 × 1,200 px inside a
 * border, and the view stops just past it, stretching like elastic if you
 * push on. Reach an edge and a note peeks out on the far side of that border,
 * inviting you to extend the wall that way; swipe on to read it all. The view
 * is always yours: nothing moves it but you. Head back in and the note goes.
 *
 * Your photo starts in the middle; in edit mode you can drag it anywhere on
 * the wall, and the notes it would cover step aside to make room.
 *
 * Friends' notes pin up around the photo; hover one (or tap it) to react,
 * share it, or find out who pinned it. Notes pinned past the border wait
 * there, folded, until you extend that way. The menu (top right) has your
 * profile, edit mode, friends, plan and settings.
 *
 * Who's signed in comes from this tab at once, then from the API (see
 * newWall); the wall and its notes are the API's (see wall/account).
 */

/** The wall has been built and shown once this visit. */
const SEEN = "pinnly:wall-seen";
/** The least time Pako flies on that cover before turning back into the P. */
const ARRIVE_MS = 650;

type Phase = "preparing" | "reveal" | "ask" | "tour" | "done";

const STEPS = ["Preparing your wall…", "Building your wall…", "Hanging your photo…", "Your wall is ready!"];
const STEP_MS = 950;

const PAKO = 46;
const talkFor = (text: string) => 1500 + text.length * 48;

/** Half of it is as far as the first square goes: it's centred on the start. Each Wall+ extension adds another beside it. */
const WALL = 1200;
/** How far past the wall's edge the view goes: just enough to see the border. */
const REACH = 80;
/** The invite sits this far outside the border. */
const GAP = 40;
/** How much further the view goes on a side while its invite shows: the gap, the note, a margin. */
const INVITE_REACH = { x: GAP + 290 + 50, y: GAP + 330 + 50 };

type Side = "top" | "right" | "bottom" | "left";
const SIDES: Side[] = ["top", "right", "bottom", "left"];

/** Notes pinned past each side, waiting for you to extend that way. */
const WAITING: Partial<Record<Side, number>> = MY_WAITING.reduce<Partial<Record<Side, number>>>((m, w) => ({ ...m, [w.side]: (m[w.side] ?? 0) + 1 }), {});
type Sheet = { kind: "share" | "reveal" | "delete" | "report"; note: WallNote } | { kind: "upgrade"; side?: Side } | null;

type Point = { x: number; y: number };

export function MyWall() {
  const [kept, setWall] = useState<NewWall | null | undefined>(undefined);
  const { me, account, notes } = useMine();
  /** Whose wall this is: a new name, username or photo shows as soon as it's changed. */
  const ready = !!kept && sameAccount(me?.username, kept.username);
  const wall = ready ? me : kept;
  const [phase, setPhase] = useState<Phase>("preparing");
  /** Logged in just now: "Welcome back" for a moment, with their first name. */
  const [welcome, setWelcome] = useState("");
  useEffect(() => {
    if (!welcome) return;
    const t = window.setTimeout(() => setWelcome(""), 3400);
    return () => clearTimeout(t);
  }, [welcome]);
  const [step, setStep] = useState(0);
  /** Arriving from Log in: the Pinnly cover shows, then lifts. */
  const [arriving, setArriving] = useState<"loading" | "ready" | "leaving" | null>(null);
  const [copied, setCopied] = useState(false);
  const photo = photoUrl(wall?.photo);
  /** Where the photo is pinned, kept for the handlers. */
  const photoAt = account.photoAt;
  const photoAtRef = useRef(photoAt);
  useEffect(() => {
    photoAtRef.current = photoAt;
  }, [photoAt]);
  const centerRef = useRef<HTMLDivElement>(null);
  const sides = account.extensions;
  const freeReveal = useFree().reveal;
  /** How much further than a free wall it goes on each side: the extensions, and any notes waiting past them. */
  const ends = wallBox(sides);
  const OUT: Record<Side, number> = {
    top: -ends.top - WALL / 2 + (WAITING.top ? OUTSIDE : 0),
    right: ends.right - WALL / 2 + (WAITING.right ? OUTSIDE : 0),
    bottom: ends.bottom - WALL / 2 + (WAITING.bottom ? OUTSIDE : 0),
    left: -ends.left - WALL / 2 + (WAITING.left ? OUTSIDE : 0),
  };
  /** Notes are stepping aside for the photo: they glide instead of jumping. */
  const [settling, setSettling] = useState(false);
  const [editing, setEditing] = useState(false);
  /** Seeing one topic's notes only (Wall+); the rest fade back. */
  const [topic, setTopic] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  /** A note that couldn't go where it was dropped: it shakes on its way back. */
  const [bumped, setBumped] = useState<string | null>(null);
  /** The side whose invite to extend is showing: the one you last pushed past. */
  const [peek, setPeek] = useState<{ side: Side; at: number } | null>(null);
  const peekRef = useRef<Side | null>(null);
  /** The side you may swipe on past, to read its invite. */
  const reachRef = useRef<Side | null>(null);
  /** Where along its side the showing invite sits, in wall px. */
  const atRef = useRef(0);
  const birdRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  /** Bumped when the tour starts or is skipped: a flight already under way is dropped. */
  const genRef = useRef(0);
  const timers = useRef<number[]>([]);
  /** The "Welcome back" waiting for the arrival cover to lift. */
  const welcomeRef = useRef("");

  // The signed-in wall, as this tab remembers it. Read once the page is in the browser, before it's first
  // drawn (a layout effect), so arriving from log-in never shows an empty page.
  useLayoutEffect(() => {
    const parsed = tabWall();
    let live = true;
    // The API has the last word: signed in from another tab, or signed out since.
    checkWall().then((found) => {
      if (!live) return;
      if (!parsed && found) {
        // Not new, just a new tab: no building up, no tour.
        session.set(SEEN, "1");
        setPhase("done");
      }
      // Another account since: the wall loaded may be the last one's.
      if (found && found.username !== parsed?.username) loadMine();
      setWall((was) => (was && found && was.username === found.username && was.name === found.name ? was : found));
    });
    const off = () => {
      live = false;
    };
    if (!parsed) return off;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only after mount
    if (session.get(SEEN)) setPhase("done"); // seen once this visit: straight to it
    setWall(parsed);
    if (session.get(PHOTO_LOST)) {
      session.remove(PHOTO_LOST);
      // Once the wall is up, so it's seen.
      window.setTimeout(() => tell("Your photo couldn't be sent. Add it again from the menu, in Profile."), 6000);
    }
    // Just logged in: a note to greet you, once.
    // A new wall builds under its own sheet; one seen before (Log in) just lifts the cover.
    const cover = !!session.get(ARRIVE_BRAND) && !!session.get(SEEN);
    session.remove(ARRIVE_BRAND);
    if (cover) setArriving("loading");
    if (session.get(WELCOME_BACK)) {
      session.remove(WELCOME_BACK);
      const first = parsed.name.split(" ")[0] || parsed.username;
      // Under the cover, it waits for the cover to lift.
      if (cover) welcomeRef.current = first;
      else setWelcome(first);
    }
    return off;
  }, []);

  /** Back from the payment page. */
  const paid = async (id: string, cancelled: boolean) => {
    const p = await backFromPaying(id, cancelled);
    if (!p) return tell("We couldn't check your payment just now. If it went through, it shows up here by itself.");
    if (p.status === "paid" && !p.given) return tell("We got your payment, but couldn't add it to your wall. The team will send your money back.");
    if (p.status === "paid" && p.what === "extension") return tell(addedText(p.side), true);
    if (p.status === "paid") {
      const note = (await reloadMine()).find((n) => n.id === p.note);
      return note && setSheet({ kind: "reveal", note });
    }
    if (p.status === "refunded") return;
    tell(cancelled || p.status === "failed" ? "No payment was made." : "Your payment is still going through. It shows up here once it does.", true);
  };

  // "Edit my wall" from another page lands here with ?edit=1; a topic with ?topic=; extending with ?extend=1.
  // Back from paying, it's ?pay= and which payment.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!["edit", "topic", "extend", "pay"].some((k) => q.has(k))) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address exists only after mount
    if (q.has("edit")) setEditing(true);
    setTopic(q.get("topic"));
    if (q.has("extend")) setSheet({ kind: "upgrade" });
    const pay = q.get("pay");
    if (pay) void paid(pay, q.has("cancel"));
    window.history.replaceState(null, "", "/wall");
  }, []);

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.current = timers.current.filter((t) => t !== id);
      fn();
    }, ms);
    timers.current.push(id);
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  /** What the view may show: the wall and just past its border; on the side you reached, its invite too. */
  const box = (withReach = true) => {
    const e = WALL / 2 + REACH;
    const r = withReach ? reachRef.current : null;
    return {
      left: -e - OUT.left - (r === "left" ? INVITE_REACH.x : 0),
      right: e + OUT.right + (r === "right" ? INVITE_REACH.x : 0),
      top: -e - OUT.top - (r === "top" ? INVITE_REACH.y : 0),
      bottom: e + OUT.bottom + (r === "bottom" ? INVITE_REACH.y : 0),
    };
  };
  const { frameRef, canvasRef, camRef, zoomRef, zoom, glide, spanFor, zoomBy, fit } = useCamera({
    enabled: !!wall,
    box,
    onMove: (c, was, byUser) => byUser && watchEdges(c, was),
  });

  /**
   * Moving out to an edge as far as the view goes shows that side's invite,
   * and lets you swipe on past to read it. Heading back in, once that border
   * is off screen, it goes. Only ever follows where you take the view.
   */
  const watchEdges = (c: Point, was: Point) => {
    const frame = frameRef.current;
    if (!frame) return;
    const b = spanFor(box(false));
    const dx = c.x - was.x;
    const dy = c.y - was.y;
    const at: Record<Side, boolean> = {
      left: c.x <= b.x[0] + 1,
      right: c.x >= b.x[1] - 1,
      top: c.y <= b.y[0] + 1,
      bottom: c.y >= b.y[1] - 1,
    };
    const toward: Record<Side, boolean> = {
      left: dx < 0 && at.left,
      right: dx > 0 && at.right,
      top: dy < 0 && at.top,
      bottom: dy > 0 && at.bottom,
    };
    const s = reachRef.current;
    // In a corner both sides are reached. Keep the one already showing while
    // you're still at its edge: switching would change how far the view may
    // go, so the view and the invite would jump back and forth.
    if (s && at[s]) {
      if (toward[s]) showPeek(s);
      return;
    }
    const side = (["left", "right", "top", "bottom"] as Side[]).find((x) => toward[x]) ?? null;
    if (side) return showPeek(side);
    if (!s) return;
    const w = frame.clientWidth / 2 / zoomRef.current;
    const h = frame.clientHeight / 2 / zoomRef.current;
    // Gone once the far edge of what waits on that side is off screen.
    const e = WALL / 2 + OUT[s];
    const gone = s === "left" ? c.x - w > -e : s === "right" ? c.x + w < e : s === "top" ? c.y - h > -e : c.y + h < e;
    if (gone) {
      reachRef.current = null;
      hidePeek();
    }
  };

  /** The invite goes; the view stays where it is. */
  const hidePeek = () => {
    peekRef.current = null;
    setPeek(null);
  };

  /** An invite peeks out past the edge you reached, level with where you are on that side. */
  const showPeek = (side: Side) => {
    if (peekRef.current === side) return;
    peekRef.current = side;
    reachRef.current = side;
    const along = side === "left" || side === "right" ? camRef.current.y : camRef.current.x;
    const room = WALL / 2 - 170;
    atRef.current = Math.max(-room, Math.min(room, along));
    setPeek({ side, at: atRef.current });
  };

  /** Bring an element on the wall into view, if it isn't, then carry on. */
  const reveal = (el: Element, then: () => void) => {
    const frame = frameRef.current;
    // Notes fixed to the screen (the tour question, the invites) don't move with the wall.
    if (!frame || !canvasRef.current?.contains(el)) return then();
    const r = el.getBoundingClientRect();
    const W = frame.clientWidth;
    const H = frame.clientHeight;
    const fits = r.left >= 24 && r.right <= W - 24 && r.top >= 120 && r.bottom <= H - 24;
    if (fits) return then();
    const z = zoomRef.current;
    glide({ x: camRef.current.x + (r.left + r.width / 2 - W / 2) / z, y: camRef.current.y + (r.top + r.height / 2 - H / 2) / z }, then);
  };

  // A topic picked: its notes gather round the photo; the view comes to see them.
  const gatheredTopic = account.plan === "plus" && !editing ? topic : null;
  useEffect(() => {
    if (gatheredTopic) glide({ x: photoAtRef.current.x, y: photoAtRef.current.y - 20 }, undefined, 650, gatherZoom());
    // Only when the topic changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gatheredTopic]);

  /** Home: back to your photo, wherever it's pinned. */
  const goHome = () => glide(photoAtRef.current, undefined, 500, 1);

  // The home button in the top bar, pressed on your own wall: back to your photo.
  useEffect(() => {
    const back = () => goHome();
    window.addEventListener("wall-home", back);
    return () => window.removeEventListener("wall-home", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pako waits off the right of the screen, to fly in.
  useEffect(() => {
    const bird = birdRef.current;
    const frame = frameRef.current;
    if (wall && bird && frame) bird.style.transform = `translate(${frame.clientWidth / 2 + 80}px, ${-frame.clientHeight * 0.35}px)`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wall]);

  // Once the wall has been shown, coming back to it skips the build-up.
  useEffect(() => {
    if (phase !== "preparing" && phase !== "reveal") session.set(SEEN, "1");
  }, [phase]);

  // Preparing: the lines tick through, then the sheet lifts.
  useEffect(() => {
    if (!wall || session.get(SEEN)) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The last line ("ready!") lets Pako turn back into the P; then the sheet lifts (see built).
    const ids = STEPS.map((_, i) => window.setTimeout(() => setStep(i), still ? 0 : i * STEP_MS));
    return () => ids.forEach(clearTimeout);
  }, [wall]);

  /** The wordmark is whole again: the sheet lifts, and then Pako asks about the tour. */
  const built = () => {
    if (phase !== "preparing") return;
    setPhase("reveal");
    later(() => setPhase("ask"), 1500);
  };

  // From Log in: Pako flies a moment on the cover, then turns back into the P.
  useEffect(() => {
    if (arriving !== "loading") return;
    const t = window.setTimeout(() => setArriving("ready"), ARRIVE_MS);
    return () => clearTimeout(t);
  }, [arriving]);
  const arrived = () => {
    setArriving("leaving");
    later(() => setArriving(null), 1000);
    if (welcomeRef.current) {
      setWelcome(welcomeRef.current);
      welcomeRef.current = "";
    }
  };

  /**
   * Pako flies to stand on top of an element, and maybe says something. He
   * lives on the wall, so he moves with it when you drag it; if the element is
   * off screen, the wall glides to it first.
   */
  const flyTo = (target: Element | null, text?: string, then?: () => void) => {
    if (!target) return;
    const gen = genRef.current;
    reveal(target, () => {
      if (gen === genRef.current) land(target, text, then);
    });
  };
  const land = (target: Element, text?: string, then?: () => void) => {
    const bird = birdRef.current;
    const bubble = bubbleRef.current;
    const canvas = canvasRef.current;
    if (!bird || !bubble || !canvas) return;
    // From the screen to the wall: the canvas's corner is the wall's (0, 0).
    // Zoomed, screen px are wall px times the zoom.
    const z = zoomRef.current;
    const o = canvas.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const x = (r.left - o.left + r.width * 0.78) / z;
    const y = (r.top - o.top) / z; // his feet on its top edge
    const was = bird.getBoundingClientRect();
    const fromX = (was.left - o.left) / z + PAKO / 2;
    if (Math.abs(x - fromX) > 4) bird.style.setProperty("--facing", x > fromX ? "1" : "-1");
    bubble.classList.remove("is-on");
    bird.classList.add("is-flying");
    bird.style.transform = `translate(${x - PAKO / 2}px, ${y - PAKO * 0.775}px)`;
    const ms = Math.min(1300, Math.max(600, Math.hypot(x - fromX, y - (was.top - o.top) / z) * 1.6));
    bird.style.transitionDuration = `${ms}ms`;
    later(() => {
      bird.classList.remove("is-flying");
      if (!text) return then?.();
      const left = r.left + r.width * 0.78 > window.innerWidth / 2;
      bubble.textContent = text;
      bubble.classList.toggle("is-left", left);
      bubble.style.transform = `translate(${x + (left ? -PAKO * 0.3 : PAKO * 0.3)}px, ${y - PAKO * 0.62}px)`;
      bubble.classList.add("is-on");
      later(() => {
        bubble.classList.remove("is-on");
        then?.();
      }, talkFor(text));
    }, ms);
  };

  // Asking: he lands on the question note.
  useEffect(() => {
    if (phase !== "ask") return;
    // Once the note has finished pinning up, so he lands on where it stays.
    const t = window.setTimeout(
      () => flyTo(document.querySelector(".mywall-ask"), "Hi! I'm Pako. Welcome to your wall!"),
      500,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => () => clearTimers(), []);

  const tour = () => {
    if (!wall) return;
    // Whatever he was saying stops: the tour starts now.
    genRef.current++;
    clearTimers();
    bubbleRef.current?.classList.remove("is-on");
    setPhase("tour");
    const beats: [string, string][] = [
      [".mywall-photo", `This is you, ${wall.name.split(" ")[0] || "friend"}, pinned on your wall. You can move it in edit mode.`],
      [".mywall-handle", `And this is your wall's address: @${wall.username}.`],
      [".mywall-share", "Share your link. Friends use it to pin notes for you."],
      [".pnote", "Their notes pin up around you. Hover one to react or share it."],
      [".topbar-burger", "Your profile, friends and settings live in here."],
      [".mywall-photo", "That's the tour! I'll be around."],
    ];
    const run = (i: number) => {
      if (i >= beats.length) return setPhase("done");
      const spot = document.querySelector(beats[i][0]);
      // A new wall has no notes to show yet.
      if (!spot) return run(i + 1);
      flyTo(spot, beats[i][1], () => run(i + 1));
    };
    // Let the ask note go first.
    later(() => run(0), 120);
  };

  const extend = (side?: Side) => setSheet({ kind: "upgrade", side });

  /**
   * Edit mode: drag a note to move it. It stays inside your wall, off the
   * photo, and never on top of another note: dropped somewhere it can't go,
   * it shakes and goes back.
   */
  const grab = (note: WallNote, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.classList.add("is-held");
    const start = { x: note.x, y: note.y };
    const from = { x: e.clientX, y: e.clientY };
    let at = start;
    const z = zoomRef.current;
    const move = (ev: PointerEvent) => {
      at = { x: start.x + (ev.clientX - from.x) / z, y: start.y + (ev.clientY - from.y) / z };
      el.style.left = `${at.x}px`;
      el.style.top = `${at.y}px`;
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.classList.remove("is-held");
      const r = el.getBoundingClientRect();
      const hits = (o: Element) => {
        const k = o.getBoundingClientRect();
        return r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top;
      };
      const others = [...document.querySelectorAll(".pnote, .mywall-photo, .mywall-plate, .mywall-share")].filter((o) => o !== el);
      const half = { w: r.width / 2 / z, h: r.height / 2 / z };
      const inside = boxInside(sides, { l: at.x - half.w, r: at.x + half.w, t: at.y - half.h, b: at.y + half.h });
      const ok = inside && !others.some(hits);
      const to = ok ? at : start;
      el.style.left = `${to.x}px`;
      el.style.top = `${to.y}px`;
      if (ok) moveOnWall(new Map([[note.id, { x: Math.round(to.x), y: Math.round(to.y) }]]));
      else {
        setBumped(note.id);
        later(() => setBumped(null), 500);
      }
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  /** An element's box on the wall, in wall px. */
  const wallRect = (el: Element): Rect => {
    const o = (canvasRef.current as HTMLElement).getBoundingClientRect();
    const z = zoomRef.current;
    const r = el.getBoundingClientRect();
    return { l: (r.left - o.left) / z, t: (r.top - o.top) / z, r: (r.right - o.left) / z, b: (r.bottom - o.top) / z };
  };
  /** The photo, its bio and its share button together, on the wall. */
  const photoRect = (): Rect | null => {
    const parts = [...(centerRef.current?.children ?? [])].filter((c) => !c.classList.contains("sr-only")).map(wallRect);
    if (!parts.length) return null;
    return {
      l: Math.min(...parts.map((p) => p.l)),
      t: Math.min(...parts.map((p) => p.t)),
      r: Math.max(...parts.map((p) => p.r)),
      b: Math.max(...parts.map((p) => p.b)),
    };
  };
  /** Each note's centre and size, as pinned (not tilted or zoomed). */
  const spots = (list: WallNote[]): Spot[] =>
    list.flatMap((n) => {
      const el = canvasRef.current?.querySelector<HTMLElement>(`.pnote[data-note="${n.id}"]`);
      return el ? [{ id: n.id, x: n.x, y: n.y, w: el.offsetWidth, h: el.offsetHeight }] : [];
    });
  /** Notes the photo covers step aside; null when there's no room for them. */
  const roomFor = (list: WallNote[]) => {
    const keep = photoRect();
    return keep ? makeRoom(spots(list), keep, (r) => boxInside(sides, r), WALL * squares(sides).length) : new Map<string, { x: number; y: number }>();
  };
  const settle = (moved: Map<string, { x: number; y: number }>, photoTo?: Point) => {
    if (!moved.size && !photoTo) return;
    setSettling(true);
    moveOnWall(moved, photoTo);
    later(() => setSettling(false), 700);
  };

  // A longer bio makes the photo's strip taller: notes it now covers step
  // aside. Only once the photo is up and still, so it's measured where it stays.
  const up = ready && phase !== "preparing" && phase !== "reveal";
  useEffect(() => {
    if (!up || editing) return;
    const t = window.setTimeout(() => {
      const keep = photoRect();
      const covered = keep && spots(notes).some((n) => n.x - n.w / 2 < keep.r && n.x + n.w / 2 > keep.l && n.y - n.h / 2 < keep.b && n.y + n.h / 2 > keep.t);
      const moved = covered ? roomFor(notes) : null;
      if (moved) settle(moved);
    }, 1200);
    return () => clearTimeout(t);
    // Only when the bio is read or changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [up, account.bio]);

  /**
   * Edit mode: drag your photo to move it. It stays inside your wall; the
   * notes it lands on step aside. If there's no room for them, it goes back.
   */
  const grabPhoto = (e: ReactPointerEvent<HTMLElement>) => {
    const el = centerRef.current;
    if (!editing || !el || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    el.classList.add("is-held");
    const start = photoAtRef.current;
    const from = { x: e.clientX, y: e.clientY };
    const z = zoomRef.current;
    const box = photoRect();
    // How far the photo's box reaches from its pin, each way: it stays inside the wall.
    const reach = box ? { l: box.l - start.x, r: box.r - start.x, t: box.t - start.y, b: box.b - start.y } : { l: 0, r: 0, t: 0, b: 0 };
    const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));
    let at = start;
    const place = (p: { x: number; y: number }) => {
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
    };
    const move = (ev: PointerEvent) => {
      const to = {
        x: clamp(start.x + (ev.clientX - from.x) / z, ends.left + 8 - reach.l, ends.right - 8 - reach.r),
        y: clamp(start.y + (ev.clientY - from.y) / z, ends.top + 8 - reach.t, ends.bottom - 8 - reach.b),
      };
      // Round a corner of an extended wall it slides along the edge.
      const fits = (p: Point) => boxInside(sides, { l: p.x + reach.l, r: p.x + reach.r, t: p.y + reach.t, b: p.y + reach.b }, 7);
      at = [to, { x: to.x, y: at.y }, { x: at.x, y: to.y }].find(fits) ?? at;
      place(at);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      el.classList.remove("is-held");
      if (at.x === start.x && at.y === start.y) return;
      const moved = roomFor(notes);
      if (!moved) {
        place(start);
        el.classList.add("is-bumped");
        later(() => el.classList.remove("is-bumped"), 500);
        return;
      }
      photoAtRef.current = at;
      settle(moved, at);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const skip = () => {
    genRef.current++;
    clearTimers();
    bubbleRef.current?.classList.remove("is-on");
    setPhase("done");
    later(() => flyTo(document.querySelector(".mywall-photo"), "Okay! I'll be right here."), 80);
  };

  const share = async () => {
    if (!wall) return;
    const link = `${window.location.origin}/w/${wall.username}`;
    try {
      if (navigator.share) await navigator.share({ title: "Pin a note on my wall", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        later(() => setCopied(false), 2000);
      }
    } catch {
      /* closed the share sheet */
    }
  };

  if (wall === undefined) return <div className="mywall" />;

  if (!wall) {
    return (
      <div className="mywall grid place-items-center p-6">
        <div className="join-card max-w-sm text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight">You&apos;re not logged in</h1>
          <p className="mt-2 text-ink-soft">Log in to see your wall, or make one. It only takes a minute.</p>
          <Link href="/" className="join-submit mt-5 inline-block">
            Back to Pinnly
          </Link>
        </div>
      </div>
    );
  }

  const shown = phase !== "preparing";
  const plus = account.plan === "plus";
  /** The topic being seen: Wall+ only. */
  const only = plus && !editing ? topic : null;
  const topicCounts: Record<string, number> = {};
  for (const n of notes) if (n.topic) topicCounts[n.topic] = (topicCounts[n.topic] ?? 0) + 1;
  /** Where the topic's notes gather, for now; the notes themselves stay put. */
  const gathered = gather(notes, only);
  const closeSheet = () => setSheet(null);

  return (
    <div className={`mywall ${shown ? "is-shown" : ""} ${phase === "ask" ? "is-asking" : ""} ${editing ? "is-editing" : ""} ${settling ? "is-settling" : ""}`}>
      <TopBar
        me={wall}
        hidden={!shown}
        photo={photo}
        onPhoto={changePhoto}
        account={account}
        setAccount={setAccount}
        noteCount={notes.length}
        topicCounts={topicCounts}
        onTopic={setTopic}
        onEdit={() => setEditing(true)}
        onUpgrade={() => setSheet({ kind: "upgrade" })}
      />
      {welcome && (
        <div className="welcome-back" role="status">
          <span className="welcome-back-pin" aria-hidden />
          <b>Welcome back, {welcome}!</b>
          <span>Your wall missed you.</span>
        </div>
      )}

      {editing && (
        <div className="editbar" role="status">
          <p>
            <b>Editing your wall.</b> Drag a note or your photo to move it; nothing overlaps.{" "}
            <span className="text-ink-soft">{plus ? "Deletes: no limit." : `Deletes left: ${5 - account.deletesUsed} of 5.`}</span>
          </p>
          <button type="button" className="join-submit" onClick={() => setEditing(false)}>
            Done
          </button>
        </div>
      )}
      {!editing && !only && phase === "done" && !welcome && <Announcement plan={account.plan} low={account.closed || !!account.teamClosed} />}
      {!editing && !only && shown && account.teamClosed && (
        <div className="editbar is-quiet" role="status">
          <p>
            <b>The Pinnly team closed your wall to new notes</b>
            {account.teamClosed.until ? ` until ${new Date(account.teamClosed.until).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : " for now."} People can still look.
          </p>
        </div>
      )}
      {!editing && !only && shown && account.closed && !account.teamClosed && (
        <div className="editbar is-quiet" role="status">
          <p>
            <b>Your wall is closed.</b> People can still look, but no one can pin.
          </p>
          <button type="button" className="join-link" onClick={() => setAccount({ closed: false })}>
            Open it
          </button>
        </div>
      )}

      <div ref={frameRef} className="mywall-frame">
        <main ref={canvasRef} className="mywall-canvas" aria-label={`@${wall.username}'s wall`}>
          <OutsideDim squares={squares(sides)} zoom={zoom} />
          {/* The wall's edge. Past it, dimmed, is the rest of the board. */}
          <Border extensions={sides} plan={account.plan} look={`mywall-edge ${sides.length ? "is-part" : ""}`} note={account.private ? " · Friends only" : ""} />

          {/* Notes pinned past the border, where they were put: blurred until you extend that way. */}
          {MY_WAITING.map((w, i) => (
            <div key={w.id} className="mywall-pin" style={{ "--i": notes.length + i } as CSSProperties}>
              <NoteCard note={w} viewer="owner" plan={account.plan} owner={wall.username} waiting sealed onUpgrade={() => extend(w.side)} />
            </div>
          ))}

          {/* The invites to extend the wall, on the far side of the border: one peeks out past the side you push. */}
          {SIDES.map((side) => (
            <section
              key={side}
              className={`mywall-invite no-drag is-${side} ${peek?.side === side ? "is-on" : ""}`}
              style={{ "--at": `${peek?.side === side ? peek.at : 0}px`, "--out": `${OUT[side]}px` } as CSSProperties}
              aria-labelledby={`invite-${side}`}
              aria-hidden={peek?.side !== side}
              inert={peek?.side !== side}
            >
              <p className="join-label">Need more room?</p>
              <h2 id={`invite-${side}`} className="mt-1 font-display text-xl font-bold tracking-tight">
                Extend your wall
              </h2>
              {WAITING[side] ? (
                <p className="mywall-invite-waiting">
                  {WAITING[side] === 1 ? "A note is" : `${WAITING[side]} notes are`} already pinned past this edge. Extend to read{" "}
                  {WAITING[side] === 1 ? "it" : "them"}.
                </p>
              ) : null}
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                Wall+ adds another 1,200 × 1,200 px on this side, room for many more notes: as many as fit without overlapping.
              </p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold tracking-tight">
                  <Price of="extension" />
                </span>
                <span className="text-sm text-ink-soft">one-time</span>
              </p>
              <button type="button" className="join-submit mt-3 w-full" onClick={() => extend(side)}>
                Extend
              </button>
              <button type="button" className="mywall-invite-close" aria-label="Close" onClick={hidePeek}>
                ×
              </button>
            </section>
          ))}

          {only && <TopicLabel at={photoAt} topic={only} count={topicCounts[only] ?? 0} onClear={() => setTopic(null)} />}

          {notes.map((n, i) => (
            <div key={n.id} className={`mywall-pin ${bumped === n.id ? "is-bumped" : ""}`} style={{ "--i": i } as CSSProperties}>
              <NoteCard
                note={gathered.has(n.id) ? { ...n, ...gathered.get(n.id), x: gathered.get(n.id)!.x + photoAt.x, y: gathered.get(n.id)!.y + photoAt.y } : n}
                away={!!only && !gathered.has(n.id)}
                viewer="owner"
                plan={account.plan}
                owner={wall.username}
                me={wall.username}
                topics={account.topics}
                onTopic={(note, t) => fileUnder(note.id, t)}
                editing={editing}
                onGrab={grab}
                onReact={(note, emoji) => reactTo(note.id, emoji)}
                onShare={(note) => setSheet({ kind: "share", note })}
                onReveal={(note) => setSheet({ kind: "reveal", note })}
                freeReveal={freeReveal}
                onReport={(note) => setSheet({ kind: "report", note })}
                onUpgrade={() => setSheet({ kind: "upgrade" })}
                onDelete={(note) => setSheet({ kind: "delete", note })}
              />
            </div>
          ))}

          <div
            ref={centerRef}
            className={`mywall-center ${editing ? "no-drag" : ""}`}
            style={{ left: photoAt.x, top: photoAt.y }}
            onPointerDown={grabPhoto}
            title={editing ? "Drag to move your photo" : undefined}
          >
            <figure className="mywall-photo">
              <div className="mywall-photo-img">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="" draggable={false} />
                ) : (
                  <span aria-hidden>{(wall.name || wall.username).charAt(0).toUpperCase()}</span>
                )}
              </div>
              <figcaption className="mywall-handle font-display text-lg font-bold tracking-tight">@{wall.username}</figcaption>
            </figure>
            {/* The @username on the photo says whose wall it is; the name is for screen readers. The bio, on a taped strip. */}
            <h1 className="sr-only">{wall.name}</h1>
            {account.bio && <p className="mywall-plate is-bio">{account.bio}</p>}
            <button type="button" className="mywall-share join-submit" onClick={share}>
              {copied ? "Link copied!" : "Share my wall"}
            </button>
          </div>

          <div ref={birdRef} className="mywall-pako" aria-hidden>
            <div className="hero-pako-body">
              <PakoWings />
              <Pako className="relative size-full text-ink" />
            </div>
          </div>
          <div ref={bubbleRef} className="pako-bubble" aria-hidden />
        </main>
      </div>

      <WallButtons
        hidden={!shown || editing}
        topics={account.topics}
        counts={topicCounts}
        topic={only}
        locked={!plus}
        onUpgrade={() => setSheet({ kind: "upgrade" })}
        onTopic={setTopic}
        onSnapshot={() =>
          snapshotWall({
            canvas: canvasRef.current as HTMLElement,
            zoom: zoomRef.current,
            squares: squares(sides),
            name: wall.name,
            username: wall.username,
            topic: only,
          })
        }
      />
      <Notice />
      <MyWallInfo
        wall={wall}
        account={account}
        photo={photo}
        notes={notes.length}
        waiting={MY_WAITING.length}
        hidden={!shown || phase !== "done" || editing}
      />
      <ZoomControls zoom={zoom} hidden={!shown} pako={phase === "done"} onIn={() => zoomBy(1.25)} onOut={() => zoomBy(1 / 1.25)} onHome={goHome} onFit={fit} />

      {sheet?.kind === "share" && <ShareSheet note={sheet.note} owner={wall.username} plan={account.plan} photo={photo} onClose={closeSheet} onUpgrade={() => setSheet({ kind: "upgrade" })} />}
      {sheet?.kind === "report" && <ReportSheet note={sheet.note} owner={wall.username} signedIn onClose={closeSheet} />}
      {sheet?.kind === "reveal" && <RevealSheet note={notes.find((n) => n.id === sheet.note.id) ?? sheet.note} onClose={closeSheet} />}
      {sheet?.kind === "upgrade" && <UpgradeSheet waiting={WAITING} from={sheet.side} onClose={closeSheet} />}
      {sheet?.kind === "delete" && (
        <DeleteSheet
          note={sheet.note}
          plan={account.plan}
          used={account.deletesUsed}
          onUpgrade={() => setSheet({ kind: "upgrade" })}
          onClose={closeSheet}
          onDelete={() => {
            deleteNote(sheet.note.id);
            closeSheet();
          }}
        />
      )}

      {phase === "ask" && (
        <div className="mywall-ask join-card" role="dialog" aria-label="Tour">
          <p className="font-display text-xl font-bold tracking-tight">Welcome to your wall!</p>
          <p className="mt-1 text-sm text-ink-soft">Want me to show you around? It&apos;s quick.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
            <button type="button" className="join-submit" onClick={tour}>
              Show me around
            </button>
            <button type="button" className="join-link" onClick={skip}>
              Skip for now
            </button>
          </div>
        </div>
      )}
      {phase === "tour" && (
        <button type="button" className="mywall-skip" onClick={skip}>
          Skip tour
        </button>
      )}

      {/* Putting it up: the Pinnly cover, Pako flying in the P's place while it's built. */}
      <div className={`mywall-sheet ${phase === "preparing" ? "" : "is-off"}`} aria-live="polite">
        <BrandLoader
          ready={step === STEPS.length - 1}
          onDone={built}
          // Keyed, so each line fades in as it changes.
          line={
            <p key={step} className="mywall-line">
              {STEPS[step]}
            </p>
          }
        />
      </div>
      {/* Back from Log in: the same cover, carried over from the landing page, lifts. */}
      {arriving && (
        <div className={`mywall-sheet ${arriving === "leaving" ? "is-off" : ""}`}>
          <BrandLoader ready={arriving !== "loading"} onDone={arrived} />
        </div>
      )}
    </div>
  );
}
