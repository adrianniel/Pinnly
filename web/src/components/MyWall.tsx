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
 * The wall drags around like the landing page's (and the portfolio pinboard):
 * a free wall is 1,000 × 1,200 px inside a border, and past its bottom edge,
 * where a Wall+ extension would go, a note invites you to extend it.
 *
 * Accounts aren't open yet, so the wall comes from this tab (see newWall).
 */

type Phase = "preparing" | "reveal" | "ask" | "tour" | "done";

const STEPS = ["Preparing your wall…", "Building your wall…", "Hanging your photo…", "Your wall is ready!"];
const STEP_MS = 950;

const PAKO = 46;
const talkFor = (text: string) => 1500 + text.length * 48;

/** A free wall, in wall px, centred on the photo. Each Wall+ extension adds another one below. */
const WALL_W = 1000;
const WALL_H = 1200;
/** How far past the wall's edges you can drag, to see the border. */
const MARGIN = 90;
/** How far below the wall you can drag: down to the invite to extend it. */
const BELOW = 720;

/** Empty places around the photo where friends' notes will go, in wall px. */
const SLOTS: { x: number; y: number; tilt: number; wide?: boolean }[] = [
  { x: -300, y: -330, tilt: -3 },
  { x: 300, y: -300, tilt: 2.5, wide: true },
  { x: -290, y: 330, tilt: 2, wide: true },
  { x: 300, y: 350, tilt: -2 },
];

type Point = { x: number; y: number };

export function MyWall() {
  const [wall, setWall] = useState<NewWall | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("preparing");
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [soon, setSoon] = useState(false);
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

  /** Where the camera may go: the wall and a little past it, and down to the invite. */
  const clampCam = (c: Point): Point => {
    const frame = frameRef.current;
    if (!frame) return c;
    const w = frame.clientWidth / 2;
    const h = frame.clientHeight / 2;
    const fit = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
    return {
      x: fit(c.x, -WALL_W / 2 - MARGIN + w, WALL_W / 2 + MARGIN - w),
      y: fit(c.y, -WALL_H / 2 - MARGIN + h, WALL_H / 2 + BELOW - h),
    };
  };

  /** Point the camera at a spot on the wall: the canvas and its dots move together. */
  const aim = (to: Point) => {
    const c = clampCam(to);
    camRef.current = c;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const w = frame.clientWidth / 2;
    const h = frame.clientHeight / 2;
    canvas.style.transform = `translate(${w - c.x}px, ${h - c.y}px)`;
    frame.style.backgroundPosition = `${w - c.x}px ${h - c.y}px`;
  };

  /** Ease the camera to a spot, then carry on. */
  const glide = (to: Point, then?: () => void, ms = 550) => {
    cancelAnimationFrame(glideRef.current);
    const from = { ...camRef.current };
    const end = clampCam(to);
    if (Math.hypot(end.x - from.x, end.y - from.y) < 2) return then?.();
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      aim({ x: from.x + (end.x - from.x) * e, y: from.y + (end.y - from.y) * e });
      if (k < 1) glideRef.current = requestAnimationFrame(step);
      else then?.();
    };
    glideRef.current = requestAnimationFrame(step);
  };

  /** Bring an element on the wall into view, if it isn't, then carry on. */
  const reveal = (el: Element, then: () => void) => {
    const frame = frameRef.current;
    if (!frame) return then();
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
      aim({ x: d.cam.x - (e.clientX - d.x), y: d.cam.y - (e.clientY - d.y) });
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
      // Coast on, slowing down.
      let v = { x: d.v.x * 16, y: d.v.y * 16 };
      const step = () => {
        v = { x: v.x * 0.92, y: v.y * 0.92 };
        if (Math.hypot(v.x, v.y) < 0.3) return;
        aim({ x: camRef.current.x + v.x, y: camRef.current.y + v.y });
        coast = requestAnimationFrame(step);
      };
      if (e.timeStamp - d.t < 80) coast = requestAnimationFrame(step);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(glideRef.current);
      cancelAnimationFrame(coast);
      aim({ x: camRef.current.x + (e.shiftKey ? e.deltaY : e.deltaX), y: camRef.current.y + (e.shiftKey ? 0 : e.deltaY) });
    };
    frame.addEventListener("pointerdown", down);
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerup", up);
    frame.addEventListener("pointercancel", up);
    frame.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(coast);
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

  useEffect(() => () => clearTimers(), []);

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

  const extend = () => {
    setSoon(true);
    flyTo(document.querySelector(".mywall-invite"), "Payments open soon! Your wall has plenty of room for now.");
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
            <span className="mywall-edge-tag">Free wall · 1,000 × 1,200 px</span>
          </div>

          {/* Past the bottom edge: where a Wall+ extension would go, and the invite to get one. */}
          <div className="mywall-more" aria-hidden />
          <section className="mywall-invite" aria-labelledby="invite-title">
            <p className="join-label">Need more room?</p>
            <h2 id="invite-title" className="mt-1 font-display text-2xl font-bold tracking-tight">
              Extend your wall
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Wall+ adds another 1,000 × 1,200 px right here, room for about 30 more notes. And you get unlimited
              delete, anonymous hints, reactions and topics.
            </p>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="font-display text-3xl font-bold tracking-tight">₱59</span>
              <span className="text-sm text-ink-soft">one-time, per extension</span>
            </p>
            <button type="button" className="join-submit mt-4 w-full" onClick={extend}>
              Extend my wall
            </button>
            {soon && (
              <p className="join-note mt-3" role="status">
                Payments open soon. Pako is still building the extra walls!
              </p>
            )}
          </section>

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
