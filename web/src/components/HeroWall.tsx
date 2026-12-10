"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";

/*
 * The landing page's first screen: an empty wall canvas that fills the
 * screen. Drag anywhere to pan; Ctrl/⌘ + scroll or pinch to zoom. What goes
 * on the wall comes later, one step at a time.
 */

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
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const viewRef = useRef(view);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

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

  const frameStyle = {
    backgroundSize: `${gridStep(view.z)}px ${gridStep(view.z)}px`,
    backgroundPosition: `calc(50% + ${view.x}px) calc(50% + ${view.y}px)`,
  } as CSSProperties;
  const canvasStyle = {
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
  } as CSSProperties;

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <h1 id="hero-title" className="sr-only">
        Pinnly — Your Personal Wall for Everyone&apos;s Words
      </h1>
      <div
        ref={frameRef}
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
    </section>
  );
}
