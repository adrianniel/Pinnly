"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";

/*
 * The landing intro. On every visit Pako appears alone in the middle of the
 * screen, shows off a few tricks, flies around the page getting smaller (as if
 * flying away from you), then lands on the logo and becomes its "P". Then the
 * site is revealed. Click or press any key to skip.
 */

/** Length of Pako's flight, from appearing to landing on the P. */
const FLIGHT = 5200;
/** Size of the bird box while it is in the middle of the screen, in px. */
const BIRD = 140;

type Pose = {
  /** Position of the bird's centre, as a fraction of the screen or in px. */
  x: number;
  y: number;
  s: number; // scale
  r?: number; // rotation, degrees
  f?: 1 | -1; // facing: 1 = right, -1 = left
  o?: number; // opacity
  at: number; // keyframe offset, 0..1
  ease?: string;
};

export function Intro() {
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const cloneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const bird = birdRef.current;
    const clone = cloneRef.current;
    if (!root || !bird || !clone) return;

    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    const running: Animation[] = [];
    let cancelled = false;
    const finish = () => {
      if (!cancelled) setDone(true);
    };

    const reveal = (delay: number, duration = 600) => {
      const a = root.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration,
        delay,
        easing: "ease-out",
        fill: "forwards",
      });
      running.push(a);
      a.finished.then(finish, () => {});
    };

    const logo = document.querySelector<HTMLElement>("[data-intro-target] [role=img]");
    if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reveal(0, 250);
      return () => {
        cancelled = true;
        running.forEach((a) => a.cancel());
      };
    }

    // Start from the top so the logo is where Pako lands, and hold the page still.
    window.scrollTo(0, 0);
    html.style.overflow = "hidden";

    // Put the stand-in logo exactly over the real one.
    const r = logo.getBoundingClientRect();
    const fs = parseFloat(getComputedStyle(logo).fontSize);
    clone.style.left = `${r.left}px`;
    clone.style.top = `${r.top}px`;
    clone.style.visibility = "visible";

    const W = window.innerWidth;
    const H = window.innerHeight;
    // The P: about a third of an em in, its cap centred half an em down.
    const px = r.left + 0.34 * fs;
    const py = r.top + 0.49 * fs;
    // The bird's body is about two thirds of its box; match it to the P's height.
    const land = (0.78 * fs) / (BIRD * 0.68);

    const C = { x: 0.5, y: 0.5 };
    const poses: Pose[] = [
      // Pop in.
      { ...C, s: 0, r: -25, o: 0, at: 0, ease: "cubic-bezier(.2,1.6,.4,1)" },
      { ...C, s: 1, r: 0, o: 1, at: 0.09 },
      // Hover and bob.
      { x: 0.5, y: 0.47, s: 1, r: -6, at: 0.15, ease: "ease-in-out" },
      { ...C, s: 1, r: 4, at: 0.21, ease: "ease-in-out" },
      // Loop the loop.
      { x: 0.5, y: 0.4, s: 1.08, r: -180, at: 0.28, ease: "ease-in-out" },
      { ...C, s: 1, r: -360, at: 0.35, ease: "ease-out" },
      // Dart left, turn, dart right.
      { x: 0.38, y: 0.52, s: 0.95, r: -350, f: -1, at: 0.41, ease: "ease-in-out" },
      { x: 0.62, y: 0.48, s: 0.95, r: -370, f: 1, at: 0.48, ease: "ease-in-out" },
      { ...C, s: 1, r: -360, at: 0.53, ease: "ease-in" },
      // Off around the page, smaller and smaller as it flies away.
      { x: 0.86, y: 0.24, s: 0.62, r: -375, at: 0.62, ease: "ease-in-out" },
      { x: 0.78, y: 0.8, s: 0.44, r: -330, f: -1, at: 0.71, ease: "ease-in-out" },
      { x: 0.18, y: 0.72, s: 0.32, r: -350, f: -1, at: 0.8, ease: "ease-in-out" },
      { x: 0.24, y: 0.3, s: 0.24, r: -372, f: 1, at: 0.88, ease: "ease-out" },
      // Swoop down onto the P.
      { x: px, y: py, s: land, r: -360, f: 1, at: 1 },
    ];

    let facing: 1 | -1 = 1;
    const frames = poses.map((p) => {
      facing = p.f ?? facing;
      const x = p.x <= 1 ? p.x * W : p.x;
      const y = p.y <= 1 ? p.y * H : p.y;
      return {
        offset: p.at,
        easing: p.ease ?? "linear",
        opacity: p.o ?? 1,
        transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${p.r ?? 0}deg) scale(${p.s * facing}, ${p.s})`,
      };
    });

    const flight = bird.animate(frames, { duration: FLIGHT, fill: "forwards" });
    running.push(flight);

    // The rest of the name fades in while Pako is away, so he has somewhere to land.
    const rest = clone.querySelector<HTMLElement>("[data-part=rest]")!;
    const p = clone.querySelector<HTMLElement>("[data-part=p]")!;
    running.push(
      rest.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 700,
        delay: FLIGHT * 0.66,
        easing: "ease-out",
        fill: "forwards",
      }),
    );

    flight.finished.then(() => {
      // Pako becomes the P.
      const swap = { duration: 280, easing: "ease-out", fill: "forwards" } as const;
      running.push(p.animate([{ opacity: 0 }, { opacity: 1 }], swap));
      running.push(bird.animate([{ opacity: 1 }, { opacity: 0 }], swap));
      html.style.overflow = prevOverflow;
      reveal(450, 700);
    }, () => {});

    const skip = () => {
      running.forEach((a) => a.cancel());
      html.style.overflow = prevOverflow;
      reveal(0, 250);
    };
    root.addEventListener("pointerdown", skip, { once: true });
    window.addEventListener("keydown", skip, { once: true });

    return () => {
      cancelled = true;
      running.forEach((a) => a.cancel());
      root.removeEventListener("pointerdown", skip);
      window.removeEventListener("keydown", skip);
      html.style.overflow = prevOverflow;
    };
  }, []);

  if (done) return null;

  return (
    <div ref={rootRef} className="intro" aria-hidden>
      {/* Without JavaScript there is no flight, so show the site straight away. */}
      <noscript>
        <style>{".intro{display:none}"}</style>
      </noscript>
      <div ref={cloneRef} className="intro-logo">
        <Logo className="text-4xl sm:text-5xl" />
      </div>
      <div ref={birdRef} className="intro-bird" style={{ width: BIRD, height: BIRD }}>
        <Pako className="pako-flap size-full text-ink" />
      </div>
    </div>
  );
}
