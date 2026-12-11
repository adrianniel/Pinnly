"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { PakoWings } from "./PakoWings";
import { PAKO_TO_P } from "./pakoMorph";

/*
 * The landing intro, on every load. The wordmark sits in the middle of a
 * plain screen with Pako standing where the "P" goes. Pako flies up a little
 * above the letters, nods once, flies back down, and his outline reshapes
 * into the P: his whole body into the letter and its tail, his eye into its
 * hole, his beak into the logo's beak. Then the whole wordmark shrinks
 * into its place in the nav while the site fades in.
 * Click or press any key to skip.
 */

const T = {
  appear: 350,
  flyUp: [450, 1050],
  nod: [1050, 1450],
  flyDown: [1450, 1950],
  morph: [1950, 2750],
  move: [2850, 3650],
  reveal: [2900, 3650],
} as const;

export function Intro() {
  const [done, setDone] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const morphRef = useRef<SVGSVGElement>(null);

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
    let cancelFrame = () => {};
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
      // Tell the page the site is in view, so the hero can pin its words up.
      document.documentElement.dataset.revealed = "";
      window.dispatchEvent(new Event("pinnly:revealed"));
    };
    const quickExit = () => {
      cancelFrame();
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

    window.scrollTo({ top: 0, behavior: "instant" });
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
      mark.style.left = `${r.left}px`;
      mark.style.top = `${r.top}px`;
      mark.style.visibility = "visible";

      const p = mark.querySelector<HTMLElement>("[data-part=p]")!;
      // Pako and the morph are laid out from the P's top-left corner.
      const stage = stageRef.current!;
      const fs = parseFloat(getComputedStyle(mark).fontSize);
      const pr = p.getBoundingClientRect();

      // App-launch size: modest, not filling the screen. Pako stands a little
      // left of the P, so centre the whole of it, Pako and all.
      const from = Math.min(r.left, pr.left - 0.2 * fs);
      const wide = r.right - from;
      const k = Math.min(W * 0.56, 340) / wide;
      let dx = W / 2 - r.left - (from - r.left + wide / 2) * k;
      const dy = H / 2 - (r.height * k) / 2 - r.top;
      // Then centre what actually shows (Pako's wings, the letters' ink), not
      // the boxes: try it in place and nudge by what's off.
      mark.style.transform = `translate(${dx}px, ${dy}px) scale(${k})`;
      const seen = [...mark.querySelectorAll<HTMLElement>(".intro-pako, [data-part]:not([data-part=p])")]
        .map((el) => el.getBoundingClientRect())
        .filter((b) => b.width > 0);
      if (seen.length) {
        const lo = Math.min(...seen.map((b) => b.left));
        const hi = Math.max(...seen.map((b) => b.right));
        dx += W / 2 - (lo + hi) / 2;
      }
      mark.style.transform = "";
      const big = `translate(${dx}px, ${dy}px) scale(${k})`;
      stage.style.left = `${(pr.left - r.left) / fs}em`;
      stage.style.top = `${(pr.top - r.top) / fs}em`;

      // 1. The wordmark fades in, big and centred, Pako standing in for the P.
      run(mark, [
        { transform: `${big} scale(0.96)`, opacity: 0 },
        { transform: big, opacity: 1 },
      ], 0, T.appear, "ease-out");

      // 2. Pako flies up above the letters, nods once, and flies back down.
      const head = bird.querySelector(".pako-head")!;
      timers.push(window.setTimeout(() => bird.classList.add("is-flying"), T.flyUp[0] - 80));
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
      timers.push(window.setTimeout(() => bird.classList.remove("is-flying"), T.flyDown[1]));

      // 3. Pako's outline reshapes into the P, point by point.
      const morph = morphRef.current!;
      const paths = [...morph.querySelectorAll("path")];
      const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
      let frame = 0;
      const draw = (t: number) => {
        PAKO_TO_P.forEach((part, i) => {
          const { from, to } = part;
          let d = "";
          for (let j = 0; j < from.length; j += 2) {
            const x = from[j] + (to[j] - from[j]) * t;
            const y = from[j + 1] + (to[j + 1] - from[j + 1]) * t;
            d += `${j ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
          }
          paths[i].setAttribute("d", `${d}Z`);
          // The beak's gap of background grows in as it reaches the i.
          if (part.kind === "beak") paths[i].setAttribute("stroke-width", (56 * t).toFixed(1));
        });
      };
      const tick = (now: number) => {
        const t = Math.min(1, (now - t0) / (T.morph[1] - T.morph[0]));
        draw(ease(t));
        if (t < 1) frame = requestAnimationFrame(tick);
        else {
          // The outline is now exactly the logo's P: hand over to the real one.
          p.style.opacity = "1";
          morph.style.visibility = "hidden";
        }
      };
      let t0 = 0;
      timers.push(
        window.setTimeout(() => {
          draw(0);
          morph.style.visibility = "visible";
          // Pako's legs are the only part with nowhere to go: they fade.
          running.push(bird.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" }));
          t0 = performance.now();
          frame = requestAnimationFrame(tick);
        }, T.morph[0]),
      );
      cancelFrame = () => cancelAnimationFrame(frame);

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
      cancelFrame();
      running.forEach((a) => a.cancel());
      timers.forEach(clearTimeout);
      bird.classList.remove("is-flying");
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
        <div ref={stageRef} className="intro-stage">
          <div ref={birdRef} className="intro-pako">
            <PakoWings />
            <Pako className="relative size-full text-ink" />
          </div>
          <svg ref={morphRef} className="intro-morph" viewBox="-300 -100 1400 1300" aria-hidden>
            {PAKO_TO_P.map((part, i) =>
              part.kind === "gap" ? (
                <path key={i} fill="var(--color-cream-deep)" />
              ) : part.kind === "beak" ? (
                <path
                  key={i}
                  fill="currentColor"
                  stroke="var(--color-cream-deep)"
                  strokeLinejoin="round"
                  paintOrder="stroke"
                />
              ) : (
                <path key={i} fill="currentColor" />
              ),
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
