"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ARRIVE, TRAVEL, TRAVEL_MS } from "./travel";
import { session } from "../storage";

/*
 * Moving around a wall, like the portfolio's pinboard:
 *   - drag it (it coasts a little when you let go), or scroll / swipe on a trackpad;
 *   - pinch with two fingers, or Ctrl/⌘ + scroll (a trackpad pinch), to zoom;
 *   - + / − / 0 and the arrow keys on the keyboard, or the controls (see ZoomControls).
 * The view stops at the edges of `box`, stretching a little past them like
 * elastic and springing back when you let go. It only moves because you
 * moved it, or because the page asked (glide).
 * A tap, not a drag, on something marked data-tap focuses it, so phones,
 * which can't hover, open a note's actions with a tap.
 */

export type Point = { x: number; y: number };
export type Box = { left: number; right: number; top: number; bottom: number };

const STRETCH = 160;
export const MAX_ZOOM = 2;
/** Zoomed out further on a phone, where the screen is small. */
const minZoom = () => (window.innerWidth < 640 ? 0.25 : 0.4);
const DOT = 28;

type Options = {
  enabled: boolean;
  /** What the view may show, in wall px. */
  box: () => Box;
  /** Every move; `byUser` is false while the page glides the view. */
  onMove?: (cam: Point, was: Point, byUser: boolean) => void;
};

export function useCamera({ enabled, box, onMove }: Options) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<Point>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  /** For the controls: the zoom, rounded to a percent. */
  const [zoom, setZoom] = useState(1);
  const glideRef = useRef(0);
  /** Where the view belongs while a trip between walls has it off the board: put back when the page is left. */
  const restRef = useRef<Point | null>(null);
  const opts = useRef({ box, onMove });
  useEffect(() => {
    opts.current = { box, onMove };
  });

  /** Where the middle of the screen may go, for a box, at the zoom now. */
  const spanFor = (b: Box) => {
    const frame = frameRef.current;
    const z = zoomRef.current;
    const w = (frame?.clientWidth ?? 0) / 2 / z;
    const h = (frame?.clientHeight ?? 0) / 2 / z;
    const span = (half: number, lo: number, hi: number): [number, number] => {
      const a = lo + half;
      const c = hi - half;
      return a > c ? [(a + c) / 2, (a + c) / 2] : [a, c];
    };
    return { x: span(w, b.left, b.right), y: span(h, b.top, b.bottom) };
  };
  const bounds = () => spanFor(opts.current.box());
  const clampCam = (c: Point): Point => {
    const b = bounds();
    return { x: Math.min(b.x[1], Math.max(b.x[0], c.x)), y: Math.min(b.y[1], Math.max(b.y[0], c.y)) };
  };
  const stretch = (c: Point): Point => {
    const b = bounds();
    const s = STRETCH / zoomRef.current;
    const give = (v: number, [lo, hi]: [number, number]) => {
      const over = v < lo ? v - lo : v > hi ? v - hi : 0;
      if (!over) return v;
      const d = Math.abs(over);
      return (over < 0 ? lo : hi) + Math.sign(over) * s * (1 - 1 / ((d * 0.55) / s + 1));
    };
    return { x: give(c.x, b.x), y: give(c.y, b.y) };
  };
  const outside = (c: Point) => {
    const k = clampCam(c);
    return Math.abs(k.x - c.x) > 0.5 || Math.abs(k.y - c.y) > 0.5;
  };

  /** Point the camera at a spot on the wall: the canvas and its dots move (and scale) together. */
  const aim = (to: Point, free = false, byUser = true) => {
    const c = free ? to : clampCam(to);
    const was = camRef.current;
    camRef.current = c;
    const frame = frameRef.current;
    const canvas = canvasRef.current;
    if (!frame || !canvas) return;
    const z = zoomRef.current;
    const w = frame.clientWidth / 2;
    const h = frame.clientHeight / 2;
    canvas.style.transform = `translate(${w - c.x * z}px, ${h - c.y * z}px) scale(${z})`;
    frame.style.backgroundPosition = `${w - c.x * z}px ${h - c.y * z}px`;
    // Zoomed far out, the dots double their spacing instead of turning into a haze.
    const dot = DOT * z * (z < 0.55 ? 2 : 1);
    frame.style.backgroundSize = `${dot}px ${dot}px`;
    frame.style.setProperty("--z", String(z));
    opts.current.onMove?.(c, was, byUser);
  };

  const setZ = (z: number) => {
    zoomRef.current = z;
    setZoom(Math.round(z * 100) / 100);
  };

  /** Zoom to z, keeping the spot under (sx, sy) on the screen where it is. */
  const zoomAt = (z: number, sx?: number, sy?: number) => {
    const frame = frameRef.current;
    if (!frame) return;
    const r = frame.getBoundingClientRect();
    const nz = Math.min(MAX_ZOOM, Math.max(minZoom(), z));
    const ox = (sx ?? r.left + r.width / 2) - r.left - r.width / 2;
    const oy = (sy ?? r.top + r.height / 2) - r.top - r.height / 2;
    const c = camRef.current;
    const z0 = zoomRef.current;
    const p = { x: c.x + ox / z0, y: c.y + oy / z0 };
    setZ(nz);
    aim(clampCam({ x: p.x - ox / nz, y: p.y - oy / nz }), true);
  };

  /** Ease the camera (and the zoom, if given) to a spot, then carry on. */
  const glide = (to: Point, then?: () => void, ms = 550, z?: number) => {
    // On the way to another wall, nothing else moves this one.
    if (frameRef.current?.classList.contains("is-travelling")) return;
    cancelAnimationFrame(glideRef.current);
    restRef.current = null;
    const from = { ...camRef.current };
    const z0 = zoomRef.current;
    const z1 = z === undefined ? z0 : Math.min(MAX_ZOOM, Math.max(minZoom(), z));
    // Clamp at the zoom it ends on.
    zoomRef.current = z1;
    const end = clampCam(to);
    zoomRef.current = z0;
    if (Math.hypot(end.x - from.x, end.y - from.y) < 2 && Math.abs(z1 - z0) < 0.005) {
      if (z1 !== z0) setZ(z1);
      aim(end, true, false);
      return then?.();
    }
    let t0 = -1;
    const step = (now: number) => {
      if (t0 < 0) t0 = now;
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - (1 - k) ** 3;
      if (z1 !== z0) setZ(z0 + (z1 - z0) * e);
      aim({ x: from.x + (end.x - from.x) * e, y: from.y + (end.y - from.y) * e }, true, false);
      if (k < 1) glideRef.current = requestAnimationFrame(step);
      else then?.();
    };
    glideRef.current = requestAnimationFrame(step);
  };

  /** The controls: a step in or out, back to the middle, or the whole wall. */
  const zoomBy = (f: number) => glide(camRef.current, undefined, 260, zoomRef.current * f);
  const home = () => glide({ x: 0, y: 0 }, undefined, 500, 1);
  const fit = () => {
    const frame = frameRef.current;
    if (!frame) return;
    const b = opts.current.box();
    const z = Math.min(frame.clientWidth / (b.right - b.left), frame.clientHeight / (b.bottom - b.top));
    glide({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }, undefined, 500, z);
  };

  // A layout effect: on arriving from another wall, the view is put where the
  // glide in starts before it is first drawn, so it never flashes at rest.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!enabled || !frame) return;
    // Pages are kept (hidden) once left, so coming back to one, it's no longer leaving.
    frame.classList.remove("is-travelling");
    aim(camRef.current);
    let drag: { id: number; x: number; y: number; cam: Point; moved: boolean; v: Point; t: number } | null = null;
    let coast = 0;
    /** On the way to another wall: the wall can't be moved until it's done. */
    let leaving = false;
    /** Fingers down, for pinching. */
    const touches = new Map<number, Point>();
    let pinch: { d: number; z: number; mid: Point } | null = null;
    const settle = () => {
      if (outside(camRef.current)) glide(clampCam(camRef.current), undefined, 420);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, textarea, select, label, .no-drag")) return;
      if (leaving) return;
      cancelAnimationFrame(glideRef.current);
      restRef.current = null;
      cancelAnimationFrame(coast);
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        frame.setPointerCapture(e.pointerId);
      } catch {
        /* a pointer that's already gone */
      }
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoomRef.current, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
        drag = null;
        return;
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cam: { ...camRef.current }, moved: false, v: { x: 0, y: 0 }, t: e.timeStamp };
      frame.classList.add("is-dragging");
    };
    const move = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size >= 2) {
        const [a, b] = [...touches.values()];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        // Two fingers: zoom about their middle, and move with it.
        const z = zoomRef.current;
        aim({ x: camRef.current.x - (mid.x - pinch.mid.x) / z, y: camRef.current.y - (mid.y - pinch.mid.y) / z }, true);
        pinch.mid = mid;
        zoomAt((pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d, mid.x, mid.y);
        return;
      }
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      const was = camRef.current;
      const z = zoomRef.current;
      aim(stretch({ x: d.cam.x - (e.clientX - d.x) / z, y: d.cam.y - (e.clientY - d.y) / z }), true);
      const dt = Math.max(1, e.timeStamp - d.t);
      d.v = { x: (camRef.current.x - was.x) / dt, y: (camRef.current.y - was.y) / dt };
      d.t = e.timeStamp;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true;
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (pinch) {
        if (touches.size < 2) {
          pinch = null;
          frame.classList.remove("is-dragging");
          settle();
        }
        return;
      }
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      drag = null;
      frame.classList.remove("is-dragging");
      if (!d.moved) {
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-tap]");
        if (hit) hit.focus();
        else (document.activeElement as HTMLElement | null)?.blur?.();
      }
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
    let wheelAt: Point | null = null;
    let wheelEnd = 0;
    const wheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest(".no-drag")) return;
      e.preventDefault();
      if (leaving) return;
      cancelAnimationFrame(glideRef.current);
      restRef.current = null;
      cancelAnimationFrame(coast);
      // Ctrl/⌘ + scroll, and a trackpad pinch (which comes as Ctrl + scroll): zoom.
      if (e.ctrlKey || e.metaKey) {
        wheelAt = null;
        zoomAt(zoomRef.current * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
        return;
      }
      const z = zoomRef.current;
      const from = wheelAt ?? camRef.current;
      wheelAt = { x: from.x + (e.shiftKey ? e.deltaY : e.deltaX) / z, y: from.y + (e.shiftKey ? 0 : e.deltaY) / z };
      const b = bounds();
      const s = (STRETCH * 3) / z;
      const reach = (v: number, [lo, hi]: [number, number]) => Math.min(hi + s, Math.max(lo - s, v));
      wheelAt = { x: reach(wheelAt.x, b.x), y: reach(wheelAt.y, b.y) };
      aim(stretch(wheelAt), true);
      clearTimeout(wheelEnd);
      wheelEnd = window.setTimeout(() => {
        wheelAt = null;
        settle();
      }, 140);
    };
    // + / − / 0 and the arrow keys on the keyboard, unless you're typing or a pop-up is open.
    const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      if (document.querySelector("[aria-modal]")) return;
      const dir = ARROWS[e.key];
      if (dir) {
        e.preventDefault();
        const step = (e.shiftKey ? 360 : 120) / zoomRef.current;
        const c = camRef.current;
        glide(clampCam({ x: c.x + dir.x * step, y: c.y + dir.y * step }), undefined, 220);
      } else if (e.key === "+" || e.key === "=") zoomBy(1.25);
      else if (e.key === "-" || e.key === "_") zoomBy(1 / 1.25);
      else if (e.key === "0") home();
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    /** A straight run across the dots, eased, ignoring the edges: the trip between walls. */
    const run = (from: Point, to: Point, ease: (k: number) => number, then?: () => void) => {
      cancelAnimationFrame(glideRef.current);
      // Time counted frame by frame, at most two frames' worth at a time: if the
      // page is busy for a moment (a new wall going up), the move carries on from
      // where it was instead of jumping to its end.
      let last = -1;
      let t = 0;
      const step = (now: number) => {
        if (last >= 0) t += Math.min(34, now - last);
        last = now;
        const k = Math.min(1, t / TRAVEL_MS);
        const e = ease(k);
        aim({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }, true, false);
        if (k < 1) glideRef.current = requestAnimationFrame(step);
        else then?.();
      };
      glideRef.current = requestAnimationFrame(step);
    };
    // Arriving from another wall: come in from the side it left by, slowing down.
    // The note is cleared once the trip ends (React may set this up twice in
    // development), and one more than a few seconds old is ignored.
    const came = session.get(ARRIVE);
    if (came) {
      try {
        const { x, y, at } = JSON.parse(came) as Point & { at: number };
        const z = zoomRef.current;
        const end = { ...camRef.current };
        if (!still && Date.now() - at < 4000) {
          const from = { x: end.x - x / z, y: end.y - y / z };
          restRef.current = end;
          aim(from, true, false);
          run(from, end, (k) => 1 - (1 - k) ** 3, () => {
            restRef.current = null;
            session.remove(ARRIVE);
          });
        } else session.remove(ARRIVE);
      } catch {
        session.remove(ARRIVE);
      }
    }
    // Leaving for another wall: speed up off this one, in some direction, then go.
    /** If the page is still here well after go() (same wall, or the navigation failed), come back. */
    let stuck = 0;
    const travel = (e: Event) => {
      const { go } = (e as CustomEvent<{ go: () => void }>).detail;
      e.preventDefault();
      if (leaving) return;
      if (still) return go();
      leaving = true;
      cancelAnimationFrame(coast);
      const a = Math.random() * Math.PI * 2;
      const dist = Math.hypot(frame.clientWidth, frame.clientHeight) * 1.1;
      const d = { x: Math.cos(a) * dist, y: Math.sin(a) * dist };
      const z = zoomRef.current;
      const from = { ...camRef.current };
      restRef.current ??= from;
      frame.classList.add("is-travelling");
      run(from, { x: from.x + d.x / z, y: from.y + d.y / z }, (k) => k ** 3, () => {
        session.set(ARRIVE, JSON.stringify({ ...d, at: Date.now() }));
        go();
        // Until the next wall is up, keep going at the speed reached (k³ ends at 3× the
        // average), so there's no stop between the two halves.
        const v = { x: (3 * d.x) / z / TRAVEL_MS, y: (3 * d.y) / z / TRAVEL_MS };
        let last = performance.now();
        const drift = (now: number) => {
          const dt = now - last;
          last = now;
          const c = camRef.current;
          aim({ x: c.x + v.x * dt, y: c.y + v.y * dt }, true, false);
          glideRef.current = requestAnimationFrame(drift);
        };
        glideRef.current = requestAnimationFrame(drift);
        stuck = window.setTimeout(() => {
          cancelAnimationFrame(glideRef.current);
          session.remove(ARRIVE);
          frame.classList.remove("is-travelling");
          leaving = false;
          glide(restRef.current ?? from, undefined, 600);
        }, 4000);
      });
    };
    window.addEventListener(TRAVEL, travel);
    const resize = () => aim(camRef.current);
    frame.addEventListener("pointerdown", down);
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerup", up);
    frame.addEventListener("pointercancel", up);
    frame.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(coast);
      cancelAnimationFrame(glideRef.current);
      clearTimeout(wheelEnd);
      clearTimeout(stuck);
      if (restRef.current) camRef.current = restRef.current;
      restRef.current = null;
      frame.removeEventListener("pointerdown", down);
      frame.removeEventListener("pointermove", move);
      frame.removeEventListener("pointerup", up);
      frame.removeEventListener("pointercancel", up);
      frame.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      window.removeEventListener(TRAVEL, travel);
      window.removeEventListener("resize", resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { frameRef, canvasRef, camRef, zoomRef, zoom, aim, glide, spanFor, zoomBy, home, fit };
}
