"use client";

import { useEffect, useRef } from "react";

/*
 * Moving around a wall: drag it (it coasts a little when you let go), or use
 * the wheel or trackpad. The view stops at the edges of `box`, stretching a
 * little past them like elastic and springing back when you let go. It only
 * ever moves because you moved it, or because the page asked (glide).
 * A tap, not a drag, on something marked data-tap focuses it, so phones,
 * which can't hover, open a note's actions with a tap.
 */

export type Point = { x: number; y: number };
export type Box = { left: number; right: number; top: number; bottom: number };

const STRETCH = 160;

export function useCamera({ enabled, box, onMove }: { enabled: boolean; box: () => Box; onMove?: (cam: Point) => void }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<Point>({ x: 0, y: 0 });
  const glideRef = useRef(0);
  const opts = useRef({ box, onMove });
  useEffect(() => {
    opts.current = { box, onMove };
  });

  const bounds = () => {
    const frame = frameRef.current;
    const w = (frame?.clientWidth ?? 0) / 2;
    const h = (frame?.clientHeight ?? 0) / 2;
    const b = opts.current.box();
    const span = (half: number, lo: number, hi: number): [number, number] => {
      const a = lo + half;
      const z = hi - half;
      return a > z ? [(a + z) / 2, (a + z) / 2] : [a, z];
    };
    return { x: span(w, b.left, b.right), y: span(h, b.top, b.bottom) };
  };
  const clampCam = (c: Point): Point => {
    const b = bounds();
    return { x: Math.min(b.x[1], Math.max(b.x[0], c.x)), y: Math.min(b.y[1], Math.max(b.y[0], c.y)) };
  };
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
    opts.current.onMove?.(c);
  };

  const glide = (to: Point, then?: () => void, ms = 550) => {
    cancelAnimationFrame(glideRef.current);
    const from = { ...camRef.current };
    const end = clampCam(to);
    if (Math.hypot(end.x - from.x, end.y - from.y) < 2) {
      aim(end, true);
      return then?.();
    }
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

  useEffect(() => {
    const frame = frameRef.current;
    if (!enabled || !frame) return;
    aim(camRef.current);
    let drag: { id: number; x: number; y: number; cam: Point; moved: boolean; v: Point; t: number } | null = null;
    let coast = 0;
    const settle = () => {
      if (outside(camRef.current)) glide(clampCam(camRef.current), undefined, 420);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, textarea, select, label, .no-drag")) return;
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
      cancelAnimationFrame(glideRef.current);
      cancelAnimationFrame(coast);
      const from = wheelAt ?? camRef.current;
      wheelAt = { x: from.x + (e.shiftKey ? e.deltaY : e.deltaX), y: from.y + (e.shiftKey ? 0 : e.deltaY) };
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
    const resize = () => aim(camRef.current);
    frame.addEventListener("pointerdown", down);
    frame.addEventListener("pointermove", move);
    frame.addEventListener("pointerup", up);
    frame.addEventListener("pointercancel", up);
    frame.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(coast);
      cancelAnimationFrame(glideRef.current);
      clearTimeout(wheelEnd);
      frame.removeEventListener("pointerdown", down);
      frame.removeEventListener("pointermove", move);
      frame.removeEventListener("pointerup", up);
      frame.removeEventListener("pointercancel", up);
      frame.removeEventListener("wheel", wheel);
      window.removeEventListener("resize", resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { frameRef, canvasRef, camRef, aim, glide };
}
