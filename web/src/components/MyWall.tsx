"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Logo } from "./Logo";
import { loadPhoto, NEW_WALL, type NewWall } from "./newWall";
import { Pako } from "./Pako";
import { PakoWings } from "./PakoWings";

/*
 * A new wall, right after sign-up. First it's put up (Pako busy, a line at a
 * time saying how far along it is), then the sheet over it lifts away and your photo
 * pins up in the middle. Then Pako offers a quick tour of it, or you skip.
 *
 * The wall drags around like the landing page's (and the portfolio pinboard),
 * and the dots go on for ever; but a free wall is 1,200 × 1,200 px inside a
 * border, and the view stops just past it. Push on past an edge and the wall
 * stretches like elastic; a note peeks out on the far side of that border,
 * inviting you to extend the wall that way, and when you let go the view
 * settles on it. After a while it goes, and the view springs back to the border.
 *
 * Accounts aren't open yet, so the wall comes from this tab (see newWall).
 */

type Phase = "preparing" | "reveal" | "ask" | "tour" | "done";

const STEPS = ["Preparing your wall…", "Building your wall…", "Hanging your photo…", "Your wall is ready!"];
const STEP_MS = 950;

const PAKO = 46;
const talkFor = (text: string) => 1500 + text.length * 48;

/** A free wall, in wall px, square and centred on the photo. Each Wall+ extension adds another beside it. */
const WALL = 1200;
/** How far past the wall's edge the view goes: just enough to see the border. */
const REACH = 80;
/** The most the wall stretches past that, like elastic, before it springs back. */
const STRETCH = 160;
/** How far you have to stretch past an edge for its invite to slide in. */
const NUDGE = 24;
/** How long an invite stays once you stop pushing. */
const PEEK_MS = 6000;
/** The invite sits this far outside the border. */
const GAP = 40;
/** How much further the view goes on a side while its invite shows: the gap, the note, a margin. */
const INVITE_REACH = { x: GAP + 290 + 50, y: GAP + 330 + 50 };

type Side = "top" | "right" | "bottom" | "left";
const SIDES: Side[] = ["top", "right", "bottom", "left"];

/** Empty places around the photo where friends' notes will go, in wall px. */
const SLOTS: { x: number; y: number; tilt: number; wide?: boolean }[] = [
  { x: -340, y: -330, tilt: -3 },
  { x: 340, y: -300, tilt: 2.5, wide: true },
  { x: -330, y: 330, tilt: 2, wide: true },
  { x: 340, y: 350, tilt: -2 },
];

type Point = { x: number; y: number };

export function MyWall() {
  const [wall, setWall] = useState<NewWall | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("preparing");
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  /** Which invite was tapped, to say payments aren't open yet. */
  const [soon, setSoon] = useState<Side | null>(null);
  /** The side whose invite to extend is showing: the one you last pushed past. */
  const [peek, setPeek] = useState<{ side: Side; at: number } | null>(null);
  const peekRef = useRef<Side | null>(null);
  /** The side the view reaches out to, while its invite shows (once you let go). */
  const reachRef = useRef<Side | null>(null);
  /** Where along its side the showing invite sits, in wall px. */
  const atRef = useRef(0);
  const peekEnd = useRef(0);
  const birdRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  /** The point of the wall in the middle of the screen. */
  const camRef = useRef<Point>({ x: 0, y: 0 });
  const glideRef = useRef(0);
  /** Bumped when the tour starts or is skipped: a flight already under way is dropped. */
  const genRef = useRef(0);
  const timers = useRef<number[]>([]);

  // The wall from sign-up. Read once the page is in the browser.
  useEffect(() => {
    const raw = sessionStorage.getItem(NEW_WALL);
    let parsed: NewWall | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as NewWall) : null;
    } catch {
      parsed = null;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only after mount
    setWall(parsed);
  }, []);

  // The photo, at full quality, from IndexedDB.
  useEffect(() => {
    if (!wall?.hasPhoto) return;
    let url = "";
    let live = true;
    loadPhoto()
      .then((blob) => {
        if (!blob || !live) return;
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [wall]);

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  /** How far the camera may go each way: the wall and its invites, no further. */
  const bounds = () => {
    const frame = frameRef.current;
    const w = (frame?.clientWidth ?? 0) / 2;
    const h = (frame?.clientHeight ?? 0) / 2;
    const edge = WALL / 2 + REACH;
    const r = reachRef.current;
    const span = (half: number, lo: number, hi: number): [number, number] => {
      const a = -lo + half;
      const b = hi - half;
      return a > b ? [(a + b) / 2, (a + b) / 2] : [a, b];
    };
    return {
      x: span(w, edge + (r === "left" ? INVITE_REACH.x : 0), edge + (r === "right" ? INVITE_REACH.x : 0)),
      y: span(h, edge + (r === "top" ? INVITE_REACH.y : 0), edge + (r === "bottom" ? INVITE_REACH.y : 0)),
    };
  };
  const clampCam = (c: Point): Point => {
    const b = bounds();
    return { x: Math.min(b.x[1], Math.max(b.x[0], c.x)), y: Math.min(b.y[1], Math.max(b.y[0], c.y)) };
  };
  /** Past the bounds the wall stretches, less and less, like elastic. */
  const stretch = (c: Point): Point => {
    const b = bounds();
    const give = (v: number, [lo, hi]: [number, number]) => {
      const over = v < lo ? v - lo : v > hi ? v - hi : 0;
      if (!over) return v;
      const d = Math.abs(over);
      return (over < 0 ? lo : hi) + Math.sign(over) * STRETCH * (1 - 1 / ((d * 0.55) / STRETCH + 1));
    };
    return { x: give(c.x, b.x), y: give(c.y, b.y) };
  };
  const outside = (c: Point) => {
    const k = clampCam(c);
    return Math.abs(k.x - c.x) > 0.5 || Math.abs(k.y - c.y) > 0.5;
  };

  /** Point the camera at a spot on the wall: the canvas and its dots move together. */
  const aim = (to: Point, free = false) => {
    const c = free ? to : clampCam(to);
    camRef.current = c;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const w = frame.clientWidth / 2;
    const h = frame.clientHeight / 2;
    canvas.style.transform = `translate(${w - c.x}px, ${h - c.y}px)`;
    frame.style.backgroundPosition = `${w - c.x}px ${h - c.y}px`;
    // Pushed past an edge: that side's invite slides in.
    if (free) {
      const k = clampCam(c);
      const dx = c.x - k.x;
      const dy = c.y - k.y;
      const side: Side | null =
        Math.abs(dx) >= Math.abs(dy)
          ? dx < -NUDGE ? "left" : dx > NUDGE ? "right" : null
          : dy < -NUDGE ? "top" : dy > NUDGE ? "bottom" : null;
      if (side) showPeek(side);
    }
  };

  /** The invite goes, and the view springs back inside the border. */
  const hidePeek = () => {
    clearTimeout(peekEnd.current);
    peekRef.current = null;
    reachRef.current = null;
    setPeek(null);
    if (outside(camRef.current)) glide(clampCam(camRef.current), undefined, 500);
  };

  /** An invite peeks out past the side you pushed, level with where you are on that side. */
  const showPeek = (side: Side) => {
    if (peekRef.current !== side) {
      peekRef.current = side;
      if (reachRef.current && reachRef.current !== side) reachRef.current = null;
      const along = side === "left" || side === "right" ? camRef.current.y : camRef.current.x;
      const room = WALL / 2 - 170;
      atRef.current = Math.max(-room, Math.min(room, along));
      setPeek({ side, at: atRef.current });
    }
    clearTimeout(peekEnd.current);
    peekEnd.current = window.setTimeout(hidePeek, PEEK_MS);
  };

  /** Ease the camera to a spot, then carry on. */
  const glide = (to: Point, then?: () => void, ms = 550) => {
    cancelAnimationFrame(glideRef.current);
    const from = { ...camRef.current };
    const end = clampCam(to);
    if (Math.hypot(end.x - from.x, end.y - from.y) < 2) return then?.();
    let t0 = -1;
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      aim({ x: from.x + (end.x - from.x) * e, y: from.y + (end.y - from.y) * e }, true);
      if (k < 1) glideRef.current = requestAnimationFrame(step);
      else then?.();
    };
    glideRef.current = requestAnimationFrame(step);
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
    glide({ x: camRef.current.x + (r.left + r.width / 2 - W / 2), y: camRef.current.y + (r.top + r.height / 2 - H / 2) }, then);
  };

  // The wall starts on the photo, and keeps the same spot in the middle when the window changes.
  useEffect(() => {
    if (!wall) return;
    aim(camRef.current);
    const bird = birdRef.current;
    const frame = frameRef.current;
    // Pako waits off the right of the screen, to fly in.
    if (bird && frame) bird.style.transform = `translate(${frame.clientWidth / 2 + 80}px, ${-frame.clientHeight * 0.35}px)`;
    const onResize = () => aim(camRef.current);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(glideRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wall]);

  // Dragging the wall around, with a little glide when you let go; the wheel moves it too.
  useEffect(() => {
    const frame = frameRef.current;
    if (!wall || !frame) return;
    let drag: { id: number; x: number; y: number; cam: Point; moved: boolean; v: Point; t: number } | null = null;
    let coast = 0;
    /** Past the edge, spring back to it. */
    const settle = () => {
      const side = peekRef.current;
      // An invite just peeked out: the view reaches out past the border to show it all.
      if (side && reachRef.current !== side) {
        reachRef.current = side;
        // Centre on the invite, as near as the view goes (a small screen centres it, a wide one stops at the reach).
        const out = WALL / 2 + GAP;
        const at = atRef.current;
        const to =
          side === "left"
            ? { x: -(out + 145), y: at }
            : side === "right"
              ? { x: out + 145, y: at }
              : side === "top"
                ? { x: at, y: -(out + 165) }
                : { x: at, y: out + 165 };
        return glide(to, undefined, 480);
      }
      if (outside(camRef.current)) glide(clampCam(camRef.current), undefined, 420);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, .mywall-invite")) return;
      cancelAnimationFrame(glideRef.current);
      cancelAnimationFrame(coast);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cam: { ...camRef.current }, moved: false, v: { x: 0, y: 0 }, t: e.timeStamp };
      frame.setPointerCapture(e.pointerId);
      frame.classList.add("is-dragging");
    };
    const move = (e: PointerEvent) => {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      const was = camRef.current;
      aim(stretch({ x: d.cam.x - (e.clientX - d.x), y: d.cam.y - (e.clientY - d.y) }), true);
      const dt = Math.max(1, e.timeStamp - d.t);
      d.v = { x: (camRef.current.x - was.x) / dt, y: (camRef.current.y - was.y) / dt };
      d.t = e.timeStamp;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true;
    };
    const up = (e: PointerEvent) => {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      drag = null;
      frame.classList.remove("is-dragging");
      // Stretched past the edge: spring back. Otherwise coast on, slowing
      // down, and if that runs past the edge, it bounces back off it.
      if (outside(camRef.current) || e.timeStamp - d.t >= 80) return settle();
      let v = { x: d.v.x * 16, y: d.v.y * 16 };
      const step = () => {
        const past = outside(camRef.current);
        v = { x: v.x * (past ? 0.7 : 0.92), y: v.y * (past ? 0.7 : 0.92) };
        if (Math.hypot(v.x, v.y) < 0.4) return settle();
        aim({ x: camRef.current.x + v.x, y: camRef.current.y + v.y }, true);
        coast = requestAnimationFrame(step);
      };
      coast = requestAnimationFrame(step);
    };
    // The wheel and trackpad stretch past the edge too, and spring back once they stop.
    let wheelAt: Point | null = null;
    let wheelEnd = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(glideRef.current);
      cancelAnimationFrame(coast);
      const from = wheelAt ?? camRef.current;
      wheelAt = { x: from.x + (e.shiftKey ? e.deltaY : e.deltaX), y: from.y + (e.shiftKey ? 0 : e.deltaY) };
      // Pushing on past the stretch adds nothing.
      const b = bounds();
      const reach = (v: number, [lo, hi]: [number, number]) => Math.min(hi + STRETCH * 3, Math.max(lo - STRETCH * 3, v));
      wheelAt = { x: reach(wheelAt.x, b.x), y: reach(wheelAt.y, b.y) };
      aim(stretch(wheelAt), true);
      clearTimeout(wheelEnd);
      wheelEnd = window.setTimeout(() => {
        wheelAt = null;
        settle();
      }, 140);
    };
    frame.addEventListener("pointerdown", down);
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerup", up);
    frame.addEventListener("pointercancel", up);
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(coast);
      clearTimeout(wheelEnd);
      frame.removeEventListener("pointerdown", down);
      frame.removeEventListener("pointermove", move);
      frame.removeEventListener("pointerup", up);
      frame.removeEventListener("pointercancel", up);
      frame.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wall]);

  // Preparing: the lines tick through, then the sheet lifts.
  useEffect(() => {
    if (!wall) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ids = STEPS.map((_, i) => window.setTimeout(() => setStep(i), still ? 0 : i * STEP_MS));
    const reveal = window.setTimeout(() => setPhase("reveal"), still ? 200 : STEPS.length * STEP_MS + 300);
    const ask = window.setTimeout(() => setPhase("ask"), still ? 300 : STEPS.length * STEP_MS + 1900);
    return () => [...ids, reveal, ask].forEach(clearTimeout);
  }, [wall]);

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
    const o = canvas.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const x = r.left - o.left + r.width * 0.78;
    const y = r.top - o.top; // his feet on its top edge
    const was = bird.getBoundingClientRect();
    const fromX = was.left - o.left + PAKO / 2;
    if (Math.abs(x - fromX) > 4) bird.style.setProperty("--facing", x > fromX ? "1" : "-1");
    bubble.classList.remove("is-on");
    bird.classList.add("is-flying");
    bird.style.transform = `translate(${x - PAKO / 2}px, ${y - PAKO * 0.775}px)`;
    const ms = Math.min(1300, Math.max(600, Math.hypot(x - fromX, y - (was.top - o.top)) * 1.6));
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

  useEffect(
    () => () => {
      clearTimers();
      clearTimeout(peekEnd.current);
    },
    [],
  );

  const tour = () => {
    if (!wall) return;
    // Whatever he was saying stops: the tour starts now.
    genRef.current++;
    clearTimers();
    bubbleRef.current?.classList.remove("is-on");
    setPhase("tour");
    const beats: [string, string][] = [
      [".mywall-photo", `This is you, ${wall.name.split(" ")[0] || "friend"}, right in the middle of your wall.`],
      [".mywall-handle", `And this is your wall's address: @${wall.username}.`],
      [".mywall-share", "Share your link. Friends use it to pin notes for you."],
      [".mywall-slot", "Their notes pin up around you. Move them wherever you like."],
      [".mywall-photo", "That's the tour! I'll be around."],
    ];
    const run = (i: number) => {
      if (i >= beats.length) return setPhase("done");
      flyTo(document.querySelector(beats[i][0]), beats[i][1], () => run(i + 1));
    };
    // Let the ask note go first.
    later(() => run(0), 120);
  };

  const extend = (side: Side) => {
    // Stays while Pako has his say.
    clearTimeout(peekEnd.current);
    setSoon(side);
    flyTo(document.querySelector(`.mywall-invite.is-${side}`), "Payments open soon! Your wall has plenty of room for now.");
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
    const link = `${window.location.origin}/@${wall.username}`;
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
          <h1 className="font-display text-2xl font-bold tracking-tight">No wall here yet</h1>
          <p className="mt-2 text-ink-soft">Make one first. It only takes a minute.</p>
          <Link href="/" className="join-submit mt-5 inline-block">
            Back to Pinnly
          </Link>
        </div>
      </div>
    );
  }

  const shown = phase !== "preparing";

  return (
    <div className={`mywall ${shown ? "is-shown" : ""} ${phase === "ask" ? "is-asking" : ""}`}>
      <nav className="mywall-nav">
        <Link href="/" aria-label="Pinnly home">
          <Logo className="text-3xl sm:text-4xl" />
        </Link>
      </nav>

      <div ref={frameRef} className="mywall-frame">
        <main ref={canvasRef} className="mywall-canvas" aria-label={`@${wall.username}'s wall`}>
          {/* The free wall's edge. Past it, dimmed, is the rest of the board. */}
          <div className="mywall-edge" aria-hidden>
            <span className="mywall-edge-tag">Free wall · 1,200 × 1,200 px</span>
          </div>

          {/* The invites to extend the wall, on the far side of the border: one peeks out past the side you push. */}
          {SIDES.map((side) => (
            <section
              key={side}
              className={`mywall-invite is-${side} ${peek?.side === side ? "is-on" : ""}`}
              style={{ "--at": `${peek?.side === side ? peek.at : 0}px` } as CSSProperties}
              aria-labelledby={`invite-${side}`}
              aria-hidden={peek?.side !== side}
              inert={peek?.side !== side}
              onPointerEnter={() => clearTimeout(peekEnd.current)}
              onPointerLeave={() => soon !== side && peek?.side === side && showPeek(side)}
            >
              <p className="join-label">Need more room?</p>
              <h2 id={`invite-${side}`} className="mt-1 font-display text-xl font-bold tracking-tight">
                Extend your wall
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                Wall+ adds another 1,200 × 1,200 px on this side, room for about 30 more notes.
              </p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold tracking-tight">₱59</span>
                <span className="text-sm text-ink-soft">one-time</span>
              </p>
              <button type="button" className="join-submit mt-3 w-full" onClick={() => extend(side)}>
                Extend this way
              </button>
              {soon === side && (
                <p className="join-note mt-3" role="status">
                  Payments open soon. Pako is still building the extra walls!
                </p>
              )}
              <button type="button" className="mywall-invite-close" aria-label="Close" onClick={hidePeek}>
                ×
              </button>
            </section>
          ))}

          {SLOTS.map((s, i) => (
            <div
              key={i}
              className={`mywall-slot ${s.wide ? "is-wide" : ""} ${s.y > 0 ? "is-low" : ""}`}
              style={{ left: s.x, top: s.y, "--tilt": `${s.tilt}deg`, "--i": i } as CSSProperties}
            >
              A friend&apos;s note will pin here
            </div>
          ))}

          <div className="mywall-center">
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
            <h1 className="mt-4 font-display text-2xl font-bold tracking-tight">{wall.name}</h1>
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

      {/* Putting it up: a sheet over the wall that lifts away when it's ready. */}
      <div className={`mywall-sheet ${phase === "preparing" ? "" : "is-off"}`} aria-live="polite">
        <div className="hero-pako-body is-flying mywall-busy" aria-hidden>
          <PakoWings />
          <Pako className="relative size-full text-ink" />
        </div>
        {/* Keyed, so each line fades in as it changes. */}
        <p key={step} className="mywall-line font-display text-xl font-bold tracking-tight">
          {STEPS[step]}
        </p>
      </div>
    </div>
  );
}
