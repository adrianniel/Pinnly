"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";

/*
 * The landing intro, on every load. The wordmark sits big in the middle of a
 * plain screen with Pako standing where the "P" goes. Pako flies up a little
 * above the letters, nods once, flies back down, and turns into the P. Then the whole
 * wordmark shrinks into its place in the nav while the site fades in.
 * Click or press any key to skip.
 */

const T = {
  appear: 350,
  flyUp: [450, 1050],
  nod: [1050, 1450],
  flyDown: [1450, 1950],
  // Starts while Pako is still settling, so the landing flows into the change.
  morph: [1700, 2500],
  move: [2650, 3450],
  reveal: [2700, 3450],
} as const;

export function Intro() {
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const bg = bgRef.current;
    const mark = markRef.current;
    const bird = birdRef.current;
    if (!root || !bg || !mark || !bird) return;

    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    const running: Animation[] = [];
    const timers: number[] = [];
    let cancelled = false;
    const run = (
      el: Element,
      frames: Keyframe[],
      start: number,
      end: number,
      easing = "ease-in-out",
      fill: FillMode = "both",
    ) => {
      const a = el.animate(frames, { delay: start, duration: end - start, easing, fill });
      running.push(a);
      return a;
    };
    const logo = document.querySelector<HTMLElement>("[data-intro-target] [role=img]");
    const restore = () => {
      html.style.overflow = prevOverflow;
      if (logo) logo.style.visibility = "";
    };
    const finish = () => {
      if (cancelled) return;
      restore();
      setDone(true);
    };
    const quickExit = () => {
      running.forEach((a) => a.cancel());
      timers.forEach(clearTimeout);
      restore();
      const a = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" });
      running.push(a);
      a.finished.then(finish, () => {});
    };

    if (!logo || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      quickExit();
      return () => {
        cancelled = true;
        running.forEach((a) => a.cancel());
      };
    }

    window.scrollTo(0, 0);
    html.style.overflow = "hidden";

    // Measure only once the fonts are in: the fallback font is a different width.
    const start = () => {
      // The real nav logo stays hidden until the intro's wordmark lands on it.
      logo.style.visibility = "hidden";

      // The stand-in wordmark lives exactly where the nav logo is, at the same
      // size. A transform blows it up into the middle of the screen; letting the
      // transform go is what flies it home into the nav.
      const r = logo.getBoundingClientRect();
      const W = window.innerWidth;
      const H = window.innerHeight;
      const k = Math.min(W * 0.78, 640) / r.width;
      const dx = W / 2 - (r.width * k) / 2 - r.left;
      const dy = H / 2 - (r.height * k) / 2 - r.top;
      mark.style.left = `${r.left}px`;
      mark.style.top = `${r.top}px`;
      mark.style.visibility = "visible";
      const big = `translate(${dx}px, ${dy}px) scale(${k})`;

      const p = mark.querySelector<HTMLElement>("[data-part=p]")!;

      // 1. The wordmark fades in, big and centred, Pako standing in for the P.
      run(mark, [
        { transform: `${big} scale(0.96)`, opacity: 0 },
        { transform: big, opacity: 1 },
      ], 0, T.appear, "ease-out");

      // 2. Pako flies up above the letters, nods once, and flies back down.
      const head = bird.querySelector(".pako-head")!;
      timers.push(window.setTimeout(() => bird.classList.add("pako-flap"), T.flyUp[0] - 80));
      // One track for up, stay, down, so no step overrides another.
      const span = T.flyDown[1] - T.flyUp[0];
      const at = (t: number) => (t - T.flyUp[0]) / span;
      run(bird, [
        { translate: "0 0", easing: "cubic-bezier(.2,.8,.3,1)" },
        { translate: "0 -0.42em", offset: at(T.flyUp[1]) },
        { translate: "0 -0.42em", offset: at(T.flyDown[0]), easing: "cubic-bezier(.5,0,.3,1)" },
        { translate: "0 0" },
      ], T.flyUp[0], T.flyDown[1], "linear");
      run(head, [
        { rotate: "0deg" },
        { rotate: "22deg", offset: 0.4 },
        { rotate: "0deg" },
      ], T.nod[0], T.nod[1]);
      timers.push(window.setTimeout(() => bird.classList.remove("pako-flap"), T.flyDown[1]));

      // 3. Pako becomes the P.
      run(bird, [
        { opacity: 1, filter: "blur(0px)", scale: "1" },
        { opacity: 0.85, filter: "blur(0.4px)", scale: "0.99", offset: 0.3 },
        { opacity: 0, filter: "blur(1.5px)", scale: "0.96" },
      ], T.morph[0], T.morph[1], "cubic-bezier(.45,0,.55,1)");
      run(p, [
        { opacity: 0, filter: "blur(2.5px)", scale: "1.03" },
        { opacity: 0.35, filter: "blur(1.5px)", scale: "1.02", offset: 0.35 },
        { opacity: 1, filter: "blur(0px)", scale: "1" },
      ], T.morph[0], T.morph[1], "cubic-bezier(.45,0,.55,1)");

      // 4. The wordmark flies into the nav while the site fades in behind it.
      run(mark, [{ transform: big }, { transform: "none" }], T.move[0], T.move[1], "cubic-bezier(.65,0,.25,1)", "forwards");
      run(bg, [{ opacity: 1 }, { opacity: 0 }], T.reveal[0], T.reveal[1], "ease-in-out")
        .finished.then(finish, () => {});

    };
    document.fonts.ready.then(() => {
      if (!cancelled) start();
    });

    root.addEventListener("pointerdown", quickExit, { once: true });
    window.addEventListener("keydown", quickExit, { once: true });

    return () => {
      cancelled = true;
      running.forEach((a) => a.cancel());
      timers.forEach(clearTimeout);
      bird.classList.remove("pako-flap");
      root.removeEventListener("pointerdown", quickExit);
      window.removeEventListener("keydown", quickExit);
      restore();
    };
  }, []);

  if (done) return null;

  return (
    <div ref={rootRef} className="intro" aria-hidden>
      {/* Without JavaScript there is no intro, so show the site straight away. */}
      <noscript>
        <style>{".intro{display:none}"}</style>
      </noscript>
      <div ref={bgRef} className="intro-bg" />
      <div ref={markRef} className="intro-mark text-4xl sm:text-5xl">
        <Logo />
        <div ref={birdRef} className="intro-pako">
          <Pako className="size-full text-ink" />
        </div>
      </div>
    </div>
  );
}
