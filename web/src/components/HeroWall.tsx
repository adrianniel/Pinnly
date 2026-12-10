"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Pako } from "./Pako";

/*
 * The landing page's first screen: an empty wall canvas that fills the
 * screen. Drag anywhere to pan. The zoom is fixed. What goes on the wall
 * comes later, one step at a time.
 */

/** The wall's fixed zoom: close enough that the dots read clearly. */
const ZOOM = 1.5;
/** Dot spacing on screen, in px (24px on the wall). */
const GRID = 24 * ZOOM;

export function HeroWall() {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const last = useRef<{ id: number; x: number; y: number } | null>(null);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (last.current) return; // one finger or pointer drags at a time
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = last.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    last.current = { id: p.id, x: e.clientX, y: e.clientY };
    setPan((v) => ({ x: v.x + dx, y: v.y + dy }));
  };

  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (last.current?.id === e.pointerId) last.current = null;
  };

  const frameStyle = {
    backgroundSize: `${GRID}px ${GRID}px`,
    backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)`,
  } as CSSProperties;
  const canvasStyle = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${ZOOM})`,
  } as CSSProperties;

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <h1 id="hero-title" className="sr-only">
        Pinnly — Your Personal Wall for Everyone&apos;s Words
      </h1>
      <div
        className="wall-frame"
        style={frameStyle}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="region"
        aria-label="Wall canvas. Drag to look around."
      >
        <div className="wall-canvas" style={canvasStyle} />
      </div>

      <nav className="wall-nav" aria-label="Main">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
          <Pako className="size-8" />
          Pinnly
        </Link>
      </nav>
    </section>
  );
}
