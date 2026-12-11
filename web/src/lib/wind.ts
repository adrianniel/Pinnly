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
 * Makes `el` swing when it receives a gust. Returns a cleanup.
 *
 * By default it's written straight to its transform (so it must not have one
 * of its own), turning around its transform-origin, which should be where it
 * hangs from. Given `pinY` (px from its top: where its pin is, centred), it
 * leaves the transform alone, for cards that are already tilted or animated:
 * the swing goes on the `rotate` and `translate` properties, turned to pivot
 * on the pin, and the flutter on `scale`.
 *
 * `gentle` is just a breath of air: one small lean that settles straight
 * back, with no swinging to and fro and one soft lift of the paper.
 */
export function sway(el: HTMLElement, maxDeg = 9, pinY?: number, gentle = false) {
  // Gentle: a softer spring, damped just enough that it never swings back.
  const stiffness = gentle ? 26 : STIFFNESS;
  const damping = gentle ? 2 * Math.sqrt(26) : DAMPING;
  let angle = 0;
  let velocity = 0;
  let flutter = 0;
  let flutterAt = 0;
  let last = 0;
  let raf = 0;

  const reset = () => {
    el.style.transform = "";
    el.style.rotate = "";
    el.style.translate = "";
    el.style.scale = "";
  };

  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    velocity += (-stiffness * angle - damping * velocity) * dt;
    angle = Math.max(-maxDeg, Math.min(maxDeg, angle + velocity * dt));
    const ft = (now - flutterAt) / 1000;
    const f = gentle
      ? flutter * Math.sin(Math.PI * Math.min(1, ft / 0.7))
      : flutter * Math.exp(-ft / 0.5) * Math.sin(ft * Math.PI * 2 * 3.1);
    if (pinY === undefined) {
      el.style.transform = `perspective(700px) rotate(${angle.toFixed(3)}deg) rotateX(${f.toFixed(3)}deg)`;
    } else {
      // Turning around the middle, then moved so the pin stays put.
      const d = pinY - el.offsetHeight / 2;
      const a = (angle * Math.PI) / 180;
      el.style.rotate = `${angle.toFixed(3)}deg`;
      el.style.translate = `${(d * Math.sin(a)).toFixed(2)}px ${(d - d * Math.cos(a)).toFixed(2)}px`;
      el.style.scale = `1 ${(1 - Math.abs(f) / 90).toFixed(4)}`;
    }
    // Sleep once it has settled.
    if (Math.abs(angle) < 0.02 && Math.abs(velocity) < 0.05 && ft > 1.5) {
      reset();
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
    velocity += -dir * (gentle ? 16 + 12 * strength : 18 + 42 * strength);
    flutter = gentle ? 1.5 + 1.5 * strength : 4 + 6 * strength;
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
    reset();
  };
}
