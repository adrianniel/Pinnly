"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { PakoProfile } from "./PakoProfile";
import { PakoWings } from "./PakoWings";
import { NOTES, PHOTO_LINES } from "./heroNotes";

/*
 * The landing page's first screen: you're already on a wall. Pako's photo is
 * pinned in the middle, friends' notes are pinned around it, and Pako flies
 * from note to note having his say about each. Drag to look around; click a
 * note and he flies straight to it. The zoom is fixed.
 */

/** The wall's fixed zoom on wide screens. */
const ZOOM_WIDE = 1.15;
/** On phones the wall shows at 1×, so the notes fit around the photo. */
const ZOOM_NARROW = 1;
/** Dot spacing on screen, px: kept wide so the dots read clearly. */
const GRID_WIDE = 36;
const GRID_NARROW = 26;
/** Where the photo's centre sits on the wall. */
const PHOTO: [number, number] = [0, -30];
const PHOTO_TILT = -2;
/** Pako's size on the wall, px. */
const PAKO = 46;
/** How long he talks, ms. */
const TALK = 2900;

/** The nav's paper slips; each sits at its own slight angle. */
const NAV = [
  { label: "How it works", href: "#how-it-works", tilt: -2 },
  { label: "Pricing", href: "#pricing", tilt: 1.5 },
  { label: "About", href: "#about", tilt: -1 },
];

type Point = { x: number; y: number };
type Drag = { id: number; x: number; y: number; sx: number; sy: number; spot: string | null };

export function HeroWall() {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [narrow, setNarrow] = useState(false);
  const last = useRef<Drag | null>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const visitRef = useRef<(spot: string) => void>(() => {});

  const zoom = narrow ? ZOOM_NARROW : ZOOM_WIDE;
  const grid = narrow ? GRID_NARROW : GRID_WIDE;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Pako's rounds. Everything here moves elements directly, off React's
  // render, so his flight stays smooth while the wall is dragged.
  useEffect(() => {
    const bird = birdRef.current;
    const bubble = bubbleRef.current;
    const canvas = canvasRef.current;
    if (!bird || !bubble || !canvas) return;
    const spotEl = (spot: string) => canvas.querySelector<HTMLElement>(`[data-spot="${spot}"]`);
    const head = bird.querySelector<SVGGElement>(".pako-head");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let gen = 0;
    let raf = 0;
    let timers: number[] = [];
    let pos: Point = { x: 0, y: 0 };
    let facing = 1;
    let history: string[] = [];
    let active: HTMLElement | null = null;

    const center = (spot: string): [number, number] => {
      if (spot === "photo") return PHOTO;
      const n = NOTES[Number(spot)];
      return narrow ? n.narrow : n.wide;
    };
    const tilt = (spot: string) => (spot === "photo" ? PHOTO_TILT : NOTES[Number(spot)].tilt);

    /** Where Pako stands on a spot: its top edge, a little right of the pin. */
    const perchOf = (spot: string): Point => {
      const el = spotEl(spot);
      const [cx, cy] = center(spot);
      const h = el?.offsetHeight ?? 120;
      const w = el?.offsetWidth ?? 140;
      const dx = w * 0.2;
      const t = (tilt(spot) * Math.PI) / 180;
      return {
        x: cx + dx * Math.cos(t) + (h / 2) * Math.sin(t),
        y: cy + dx * Math.sin(t) - (h / 2) * Math.cos(t) + 1,
      };
    };

    const place = (p: Point, lean = 0) => {
      pos = p;
      bird.style.transform = `translate(${p.x - PAKO / 2}px, ${p.y - PAKO * 0.775}px)`;
      bird.style.setProperty("--facing", String(facing));
      bird.style.setProperty("--lean", `${lean}deg`);
    };

    const clear = () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      timers = [];
    };
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

    const hush = () => {
      bubble.classList.remove("is-on");
      active?.removeAttribute("data-active");
      active = null;
    };

    const say = (spot: string, text: string) => {
      const el = spotEl(spot);
      active = el;
      el?.setAttribute("data-active", "");
      // Speak toward the middle of the screen, so the bubble stays in view.
      const r = bird.getBoundingClientRect();
      const left = r.left + r.width / 2 > window.innerWidth / 2;
      // He turns to the bubble's side to talk.
      facing = left ? -1 : 1;
      place(pos);
      bubble.textContent = text;
      bubble.classList.toggle("is-left", left);
      bubble.style.transform = `translate(${pos.x + (left ? -PAKO * 0.45 : PAKO * 0.45)}px, ${pos.y - PAKO * 0.62}px)`;
      bubble.classList.add("is-on");
      head?.animate(
        [{ transform: "rotate(0)" }, { transform: "rotate(20deg)", offset: 0.4 }, { transform: "rotate(0)" }],
        { duration: 420, easing: "ease-in-out" },
      );
    };

    /** A spot whose whole card is on screen, below the nav. */
    const inView = (spot: string) => {
      const r = spotEl(spot)?.getBoundingClientRect();
      return !!r && r.left > 8 && r.right < window.innerWidth - 8 && r.top > 90 && r.bottom < window.innerHeight - 8;
    };

    const pickNext = () => {
      const spots = ["photo", ...NOTES.map((_, i) => String(i))];
      const seen = spots.filter(inView);
      const fresh = seen.filter((s) => !history.includes(s));
      const pool = fresh.length ? fresh : seen.filter((s) => s !== history[history.length - 1]);
      if (!pool.length) return "photo";
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const line = (spot: string) =>
      spot === "photo"
        ? PHOTO_LINES[1 + Math.floor(Math.random() * (PHOTO_LINES.length - 1))]
        : NOTES[Number(spot)].pako;

    /** Fly in an arc from where he is now to the spot, then have his say. */
    const visit = (spot: string, text = line(spot)) => {
      const g = ++gen;
      clear();
      hush();
      history = [...history, spot].slice(-3);
      const from = { ...pos };
      const to = perchOf(spot);
      const dist = Math.hypot(to.x - from.x, to.y - from.y);

      const land = () => {
        if (g !== gen) return;
        bird.classList.remove("is-flying");
        place(to);
        say(spot, text);
        later(() => {
          hush();
          later(() => visit(pickNext()), 650);
        }, TALK);
      };

      if (still || dist < 2) return land();

      if (Math.abs(to.x - from.x) > 4) facing = to.x > from.x ? 1 : -1;
      bird.classList.add("is-flying");
      const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 50 - dist * 0.18 };
      const ms = Math.min(1500, Math.max(650, dist * 1.7));
      const t0 = performance.now();
      const step = (now: number) => {
        if (g !== gen) return;
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        const u = 1 - e;
        const p = {
          x: u * u * from.x + 2 * u * e * ctrl.x + e * e * to.x,
          y: u * u * from.y + 2 * u * e * ctrl.y + e * e * to.y,
        };
        // Lean into the flight, levelling out to land.
        place(p, Math.sin(k * Math.PI) * 10);
        if (k < 1) raf = requestAnimationFrame(step);
        else land();
      };
      raf = requestAnimationFrame(step);
    };
    visitRef.current = visit;

    // He waits on his photo until the intro is over, then says hello.
    place(perchOf("photo"));
    const begin = () => later(() => visit("photo", PHOTO_LINES[0]), 500);
    if (document.documentElement.dataset.revealed !== undefined) begin();
    else {
      window.addEventListener("pinnly:revealed", begin, { once: true });
      later(begin, 6000);
    }

    return () => {
      gen++;
      clear();
      window.removeEventListener("pinnly:revealed", begin);
      bird.classList.remove("is-flying");
    };
  }, [narrow]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (last.current) return; // one finger or pointer drags at a time
    const spot = (e.target as HTMLElement).closest<HTMLElement>("[data-spot]")?.dataset.spot ?? null;
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, spot };
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = last.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    last.current = { ...p, x: e.clientX, y: e.clientY };
    setPan((v) => ({ x: v.x + dx, y: v.y + dy }));
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = last.current;
    if (p?.id !== e.pointerId) return;
    last.current = null;
    // A tap on a note, not a drag: send Pako over.
    const moved = Math.hypot(e.clientX - p.sx, e.clientY - p.sy);
    if (e.type === "pointerup" && moved < 6 && p.spot) visitRef.current(p.spot);
  };

  const frameStyle = {
    backgroundSize: `${grid}px ${grid}px`,
    backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)`,
  } as CSSProperties;
  const canvasStyle = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
  } as CSSProperties;

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <div
        className="wall-frame"
        style={frameStyle}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="region"
        aria-label="A sample wall. Drag to look around."
      >
        <div ref={canvasRef} className="wall-canvas" style={canvasStyle}>
          <figure
            data-spot="photo"
            className="wall-photo"
            style={{ left: PHOTO[0], top: PHOTO[1], "--tilt": `${PHOTO_TILT}deg` } as CSSProperties}
          >
            <PakoProfile className="block size-[160px]" />
            <figcaption className="font-display text-lg font-bold tracking-tight">pako</figcaption>
          </figure>

          <h1
            id="hero-title"
            className="wall-title font-display font-bold tracking-tight"
            style={{ top: narrow ? 108 : 104 }}
          >
            Your Personal Wall for Everyone&apos;s Words
          </h1>

          {NOTES.map((n, i) => {
            const [x, y] = narrow ? n.narrow : n.wide;
            return (
              <figure
                key={n.author}
                data-spot={i}
                className={`wall-note wall-note-${n.color}`}
                style={{ left: x, top: y, "--tilt": `${n.tilt}deg` } as CSSProperties}
              >
                <blockquote>{n.message}</blockquote>
                <figcaption>— {n.author}</figcaption>
              </figure>
            );
          })}

          <div ref={bubbleRef} className="pako-bubble" aria-hidden />
          <div ref={birdRef} className="hero-pako" aria-hidden>
            <div className="hero-pako-body">
              <PakoWings />
              <Pako className="relative size-full text-ink" />
            </div>
          </div>
        </div>
      </div>

      <nav className="wall-nav" aria-label="Main">
        <Link href="/" aria-label="Pinnly home" data-intro-target>
          <Logo className="text-4xl sm:text-5xl" />
        </Link>
        {/* Slips of white paper taped to the wall. */}
        <ul className="nav-slips">
          {NAV.map((item) => (
            <li key={item.href}>
              <a href={item.href} className="nav-slip" style={{ "--tilt": `${item.tilt}deg` } as CSSProperties}>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
