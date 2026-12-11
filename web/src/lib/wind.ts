/*
 * Wind for things that hang from a pin or a strip of tape, as on the
 * portfolio pinboard. A gust gives the piece a push; it then swings around
 * its top on a damped spring (a few smaller and smaller swings) while the
 * paper flutters a little towards and away from the wall. Pako sends a gust
 * whenever he flies past.
 */

const GUST = "pinnly:gust";

export type Gust = {
  /** Which way the air moves: +1 to the right, -1 to the left. */
  dir: number;
  /** 0..1: a close, fast pass is a strong gust. */
  strength: number;
};

/** Sends a gust to an element that sways (see `sway`). */
export function gust(el: Element, detail: Gust) {
  el.dispatchEvent(new CustomEvent<Gust>(GUST, { detail }));
}

const STIFFNESS = 58; // spring pulling it back to rest
const DAMPING = 3.1; // air and friction slowing it down

/**
 * Makes `el` swing when it receives a gust, written straight to its
 * transform (so it must not have one of its own). It turns around its
 * transform-origin, which should be where it hangs from. Returns a cleanup.
 */
export function sway(el: HTMLElement, maxDeg = 9) {
  let angle = 0;
  let velocity = 0;
  let flutter = 0;
  let flutterAt = 0;
  let last = 0;
  let raf = 0;

  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    velocity += (-STIFFNESS * angle - DAMPING * velocity) * dt;
    angle = Math.max(-maxDeg, Math.min(maxDeg, angle + velocity * dt));
    const ft = (now - flutterAt) / 1000;
    const f = flutter * Math.exp(-ft / 0.5) * Math.sin(ft * Math.PI * 2 * 3.1);
    el.style.transform = `perspective(700px) rotate(${angle.toFixed(3)}deg) rotateX(${f.toFixed(3)}deg)`;
    // Sleep once it has settled.
    if (Math.abs(angle) < 0.02 && Math.abs(velocity) < 0.05 && ft > 1.5) {
      el.style.transform = "";
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(step);
  };

  const onGust = (e: Event) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { dir, strength } = (e as CustomEvent<Gust>).detail;
    // Hanging from the top: air pushing right swings the bottom right,
    // which is a turn to the left (negative degrees).
    velocity += -dir * (18 + 42 * strength);
    flutter = 4 + 6 * strength;
    flutterAt = performance.now();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
  };

  el.addEventListener(GUST, onGust);
  return () => {
    el.removeEventListener(GUST, onGust);
    cancelAnimationFrame(raf);
    el.style.transform = "";
  };
}
