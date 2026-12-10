"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Pako } from "./Pako";

/*
 * The landing page's first screen: a whole wall, like the portfolio pinboard.
 * A pinned photo in the middle, sticky notes all around it, drag anywhere to
 * look around, Ctrl/⌘ + scroll or pinch to zoom. The notes are samples until
 * real walls load from the API.
 */

type NoteColor = "paper" | "butter" | "kraft" | "ink";
type SampleNote = {
  message: string;
  author: string;
  color: NoteColor;
  tilt: number;
  /** Board coordinates: (0, 0) is the photo in the middle. */
  x: number;
  y: number;
};

const NOTES: SampleNote[] = [
  { message: "Proud of you, always. Keep building!", author: "Mama", color: "butter", tilt: -4, x: -330, y: -150 },
  { message: "Best groupmate ever. Libre ko next time ha 😄", author: "Kyle", color: "paper", tilt: 3, x: 320, y: -170 },
  { message: "Your portfolio inspired me to start mine.", author: "Anna", color: "kraft", tilt: 5, x: -360, y: 140 },
  { message: "See you sa Bohol this summer!", author: "Jem", color: "ink", tilt: -3, x: 340, y: 150 },
  { message: "Thank you for helping me debug at 2AM. Legend.", author: "Paolo", color: "paper", tilt: -2, x: -40, y: -330 },
  { message: "Kanus-a ka mo-uli? Miss na ka namo.", author: "Lola", color: "butter", tilt: 4, x: 10, y: 330 },
  { message: "The hummingbird is so cute 🐦", author: "Bea", color: "kraft", tilt: -5, x: 640, y: -20 },
  { message: "Congrats on shipping your app!", author: "Sir Mark", color: "ink", tilt: 2, x: -660, y: -10 },
  { message: "Pin me back, I have a wall too!", author: "Rhea", color: "paper", tilt: 3, x: -620, y: 300 },
  { message: "Coffee soon? ☕", author: "Ivan", color: "butter", tilt: -3, x: 640, y: 320 },
  { message: "Happy birthday!! 🎉", author: "Tita Joy", color: "kraft", tilt: 4, x: 620, y: -330 },
  { message: "Salamat sa tanan, bai.", author: "Carlo", color: "ink", tilt: -4, x: -640, y: -330 },
];

type View = { x: number; y: number; z: number };
const MIN_Z = 0.35;
const MAX_Z = 1.6;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** The dot spacing on screen: 24px on the board, doubled while denser than 10px. */
const gridStep = (z: number) => {
  let step = 24 * z;
  while (step < 10) step *= 2;
  return step;
};

export function HeroWall() {
  const frameRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  /** Where the photo sits: centred in the part of the board under the header. */
  const home = useCallback((): View => {
    const lift = (headRef.current?.offsetHeight ?? 0) / 2;
    const small = typeof window !== "undefined" && window.innerWidth < 640;
    return { x: 0, y: lift, z: small ? 0.6 : 1 };
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => setView(home()));
    return () => cancelAnimationFrame(id);
  }, [home]);

  const zoomAt = useCallback((cx: number, cy: number, z: number) => {
    const r = frameRef.current!.getBoundingClientRect();
    setView((v) => {
      const nz = clamp(z, MIN_Z, MAX_Z);
      // Keep the point under the cursor where it is.
      const px = cx - r.left - r.width / 2;
      const py = cy - r.top - r.height / 2;
      return { x: px - ((px - v.x) / v.z) * nz, y: py - ((py - v.y) / v.z) * nz, z: nz };
    });
  }, []);

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms. A plain wheel scrolls the page,
  // so visitors can still reach the rest of the landing page.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, viewRef.current.z * Math.exp(-e.deltaY * 0.0022));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomAt]);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: viewRef.current.z };
    }
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d);
    } else {
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    }
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  const zoomBy = (factor: number) => {
    const r = frameRef.current!.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, view.z * factor);
  };

  const frameStyle = {
    backgroundSize: `${gridStep(view.z)}px ${gridStep(view.z)}px`,
    backgroundPosition: `calc(50% + ${view.x}px) calc(50% + ${view.y}px)`,
  } as CSSProperties;
  const canvasStyle = {
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
  } as CSSProperties;

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <div
        ref={frameRef}
        className="wall-frame"
        style={frameStyle}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="region"
        aria-label="An example Pinnly wall. Drag to look around."
      >
        <div className="wall-canvas" style={canvasStyle}>
          <figure className="wall-photo">
            <div className="flex aspect-square items-center justify-center bg-ink font-display text-7xl font-bold text-cream">
              N
            </div>
            <figcaption className="mt-3 text-center font-mono text-[0.65rem] uppercase tracking-wider text-ink-soft">
              pinnly.app/@niel
            </figcaption>
            <span className="wall-pin" aria-hidden />
            <Pako className="pako-bob absolute -top-10 left-3 size-12 text-ink" />
          </figure>

          {NOTES.map((note) => (
            <div
              key={note.author}
              className={`note note-${note.color} wall-note`}
              style={
                {
                  "--x": `${note.x}px`,
                  "--y": `${note.y}px`,
                  "--tilt": `${note.tilt}deg`,
                } as CSSProperties
              }
            >
              <p className="text-[0.95rem] leading-snug">{note.message}</p>
              <p className="note-meta">— {note.author}</p>
            </div>
          ))}
        </div>

        <div className="wall-controls">
          <button type="button" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out">
            −
          </button>
          <button type="button" onClick={() => setView(home())} aria-label="Back to the photo">
            ⌖
          </button>
          <button type="button" onClick={() => zoomBy(1.25)} aria-label="Zoom in">
            +
          </button>
        </div>
      </div>

      {/* The heading floats over the top of the wall, on frosted glass. */}
      <header ref={headRef} className="wall-head">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
              <Pako className="size-7" />
              Pinnly
            </Link>
            <button
              type="button"
              className="rounded-full border border-ink/20 bg-cream/60 px-4 py-2 text-sm font-medium transition-colors hover:bg-ink hover:text-cream"
            >
              Sign in
            </button>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
            <div>
              <h1
                id="hero-title"
                className="font-display text-[clamp(1.75rem,4vw,3rem)] font-bold leading-[1.02] tracking-tight"
              >
                Your Personal Wall for Everyone&apos;s Words
              </h1>
              <p className="mt-2 max-w-xl text-ink-soft">
                Your photo in the middle, everyone&apos;s notes around it. Drag to look around.
              </p>
            </div>
            <button
              type="button"
              className="rounded-full bg-ember px-6 py-3 font-medium text-on-ember shadow-sm transition-colors hover:bg-ember-hot"
            >
              Continue with Google
            </button>
          </div>
        </div>
      </header>

      <a href="#how-it-works" className="wall-scroll">
        How it works ↓
      </a>
    </section>
  );
}
