"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { PakoWings } from "./PakoWings";
import { drawPakoMorph, PAKO_TO_P } from "./pakoMorph";

/*
 * The Pinnly wordmark while something loads, like the landing intro: Pako
 * stands in for the P, flying and bobbing up and down a little. Once `ready`,
 * he settles back into the P's place, folds his wings, and his outline
 * reshapes into the letter. Then `onDone`, so the page can lift the cover.
 * Put it on a plain cream-deep background (the logo's beak cuts into it).
 */

const T = {
  /** Settling from wherever the bob had him. */
  settle: 420,
  /** Then the morph into the P. */
  morph: [520, 1320],
  /** A beat on the finished wordmark before the page goes on. */
  hold: 420,
} as const;

export function BrandLoader({ ready, line, onDone, className = "" }: { ready: boolean; line?: ReactNode; onDone?: () => void; className?: string }) {
  const markRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const morphRef = useRef<SVGSVGElement>(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  /** Pako has been put on the P's spot (after the fonts are in, so it's measured right). */
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => {
      const mark = markRef.current;
      const stage = stageRef.current;
      const p = mark?.querySelector<HTMLElement>("[data-part=p]");
      if (!live || !mark || !stage || !p) return;
      const fs = parseFloat(getComputedStyle(mark).fontSize);
      const r = mark.getBoundingClientRect();
      const pr = p.getBoundingClientRect();
      stage.style.left = `${(pr.left - r.left) / fs}em`;
      stage.style.top = `${(pr.top - r.top) / fs}em`;
      setPlaced(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!ready || !placed) return;
    const mark = markRef.current;
    const bird = birdRef.current;
    const morph = morphRef.current;
    const p = mark?.querySelector<HTMLElement>("[data-part=p]");
    if (!mark || !bird || !morph || !p) return;
    const timers: number[] = [];
    const running: Animation[] = [];
    let frame = 0;
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
    const finish = () => doneRef.current?.();

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bird.style.opacity = "0";
      p.style.opacity = "1";
      later(finish, 200);
      return () => timers.forEach(clearTimeout);
    }

    // 1. He settles from wherever the bob had him, and folds his wings.
    const from = getComputedStyle(bird).translate;
    bird.classList.remove("is-bobbing");
    running.push(
      bird.animate([{ translate: from === "none" ? "0 0" : from }, { translate: "0 0" }], {
        duration: T.settle,
        easing: "cubic-bezier(.2,.8,.3,1)",
        fill: "forwards",
      }),
    );
    later(() => bird.classList.remove("is-flying"), T.settle - 60);

    // 2. His outline reshapes into the P; the real P takes over, with a little pop.
    const paths = [...morph.querySelectorAll("path")];
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    let t0 = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / (T.morph[1] - T.morph[0]));
      drawPakoMorph(paths, ease(t));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      p.style.opacity = "1";
      morph.style.visibility = "hidden";
      running.push(p.animate([{ scale: 1 }, { scale: 1.07 }, { scale: 1 }], { duration: 380, easing: "ease-out" }));
      later(finish, T.hold);
    };
    later(() => {
      drawPakoMorph(paths, 0);
      morph.style.visibility = "visible";
      // His legs have nowhere to go: they fade.
      running.push(bird.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }));
      t0 = performance.now();
      frame = requestAnimationFrame(tick);
    }, T.morph[0]);

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      running.forEach((a) => a.cancel());
    };
  }, [ready, placed]);

  return (
    <div className={`brand-load ${className}`} aria-hidden>
      <div ref={markRef} className={`brand-load-mark text-6xl sm:text-7xl ${placed ? "is-placed" : ""}`}>
        <Logo />
        <div ref={stageRef} className="intro-stage">
          <div ref={birdRef} className="intro-pako is-flying is-bobbing">
            <PakoWings />
            <Pako className="relative size-full text-ink" />
          </div>
          <svg ref={morphRef} className="intro-morph" viewBox="-300 -100 1400 1300" aria-hidden>
            {PAKO_TO_P.map((part, i) =>
              part.kind === "gap" ? (
                <path key={i} fill="var(--color-cream-deep)" />
              ) : part.kind === "beak" ? (
                <path key={i} fill="currentColor" stroke="var(--color-cream-deep)" strokeLinejoin="round" paintOrder="stroke" />
              ) : (
                <path key={i} fill="currentColor" />
              ),
            )}
          </svg>
        </div>
      </div>
      {line && <div className="brand-load-line">{line}</div>}
    </div>
  );
}
