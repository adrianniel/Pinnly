"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Pako } from "./Pako";

/*
 * "How it works", as three index cards pinned further down the same wall,
 * tied pin to pin with a string like a planning board. When the section
 * scrolls into view the cards pin up one by one and the string draws across,
 * with Pako perched on it.
 */

const STEPS: { title: string; body: string; tilt: number; art: ReactNode }[] = [
  {
    title: "Sign in with Google",
    body: "One tap with your Gmail. Every note carries a real name, so your wall stays kind.",
    tilt: -2.5,
    art: <SignInArt />,
  },
  {
    title: "Pin on anyone's wall",
    body: "A thank-you, a memory, or just hello. Pick a paper and pin it anywhere on a friend's wall.",
    tilt: 2,
    art: <PinArt />,
  },
  {
    title: "Open your own wall",
    body: "Choose your photo and style, then share your link or put it in your bio.",
    tilt: -1.5,
    art: <WallArt />,
  },
];

type Point = { x: number; y: number };
type Geo = { path: string; pins: Point[]; pako: Point & { angle: number } } | null;

export function HowItWorks() {
  const boardRef = useRef<HTMLDivElement>(null);
  const stringRef = useRef<SVGPathElement>(null);
  const [geo, setGeo] = useState<Geo>(null);
  const [shown, setShown] = useState(false);

  // Tie the string through the pins, sagging a little between each pair.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      // From layout, not the screen: the cards are still mid-animation when
      // this first runs. Each pin is 15px below its card's top, turned with
      // the card's tilt.
      const pins = [...board.querySelectorAll<HTMLElement>(".step-card")].map((li, i) => {
        const ol = li.offsetParent as HTMLElement;
        const cx = ol.offsetLeft + li.offsetLeft + li.offsetWidth / 2;
        const cy = ol.offsetTop + li.offsetTop + li.offsetHeight / 2;
        const v = 15 - li.offsetHeight / 2;
        const t = (STEPS[i].tilt * Math.PI) / 180;
        return { x: cx - v * Math.sin(t), y: cy + v * Math.cos(t) };
      });
      if (pins.length < 2) return;

      // Stacked on a phone, a string would run over the cards' text, so the
      // cards are only pinned, and Pako sits on the top edge of the last one.
      if (Math.abs(pins[1].x - pins[0].x) < 40) {
        const li = board.querySelectorAll<HTMLElement>(".step-card")[pins.length - 1];
        const tilt = STEPS[pins.length - 1].tilt;
        const t = (tilt * Math.PI) / 180;
        const along = li.offsetWidth * 0.3;
        const p = pins[pins.length - 1];
        setGeo({
          path: "",
          pins,
          pako: {
            x: p.x + along * Math.cos(t) + 15 * Math.sin(t),
            y: p.y + along * Math.sin(t) - 15 * Math.cos(t),
            angle: tilt,
          },
        });
        return;
      }

      let d =`M${pins[0].x} ${pins[0].y}`;
      const ctrls: { x: number; y: number }[] = [];
      for (let i = 1; i < pins.length; i++) {
        const a = pins[i - 1];
        const z = pins[i];
        const sag = Math.max(14, Math.abs(z.x - a.x) * 0.16);
        const c = { x: (a.x + z.x) / 2 + (Math.abs(z.x - a.x) < 40 ? 34 : 0), y: (a.y + z.y) / 2 + sag };
        ctrls.push(c);
        d += ` Q${c.x} ${c.y} ${z.x} ${z.y}`;
      }
      // Pako sits halfway along the second stretch of string.
      const k = Math.min(1, pins.length - 1);
      const a = pins[k];
      const z = pins[k + 1] ?? pins[k];
      const c = ctrls[k] ?? a;
      const t = 0.5;
      const x = (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * z.x;
      const y = (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * z.y;
      const dx = 2 * (1 - t) * (c.x - a.x) + 2 * t * (z.x - c.x);
      const dy = 2 * (1 - t) * (c.y - a.y) + 2 * t * (z.y - c.y);
      setGeo({ path: d, pins, pako: { x, y, angle: (Math.atan2(dy, dx) * 180) / Math.PI } });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(board);
    return () => ro.disconnect();
  }, []);

  // Pin everything up the first time the board comes into view.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(board);
    return () => io.disconnect();
  }, []);

  // The string draws itself in once its length is known.
  useEffect(() => {
    const s = stringRef.current;
    if (!s || !geo) return;
    s.style.setProperty("--len", String(Math.ceil(s.getTotalLength())));
  }, [geo]);

  return (
    <section id="how-it-works" className="steps-wall" aria-labelledby="how-title">
      <div className="mx-auto w-full max-w-6xl px-6 py-24 sm:py-28">
        <h2 id="how-title" className="tape-label font-display text-3xl font-bold tracking-tight sm:text-4xl">
          How it works
        </h2>

        <div ref={boardRef} className={`steps-board ${shown ? "is-shown" : ""}`}>
          <svg className="steps-string" aria-hidden>
            <defs>
              <radialGradient id="pin-head" cx="35%" cy="30%" r="70%">
                <stop offset="0" stopColor="#e98a5c" />
                <stop offset="0.55" stopColor="var(--color-ember)" />
                <stop offset="1" stopColor="#6e2a0e" />
              </radialGradient>
            </defs>
            {geo?.path && <path ref={stringRef} className="steps-thread" d={geo.path} />}
            {/* The pin heads sit over the string, holding it down. */}
            {geo?.pins.map((p, i) => (
              <circle
                key={i}
                className="steps-pinhead"
                cx={p.x}
                cy={p.y}
                r="7"
                style={{ "--i": i } as CSSProperties}
              />
            ))}
          </svg>

          <ol className="relative grid gap-16 md:grid-cols-3 md:gap-10">
            {STEPS.map((s, i) => (
              <li
                key={s.title}
                className="step-card"
                style={{ "--tilt": `${s.tilt}deg`, "--i": i } as CSSProperties}
              >
                <span className="step-num" aria-hidden>
                  0{i + 1}
                </span>
                <div className="step-art" aria-hidden>
                  {s.art}
                </div>
                <h3 className="font-display text-xl font-bold tracking-tight">{s.title}</h3>
                <p className="mt-2 leading-relaxed text-ink-soft">{s.body}</p>
              </li>
            ))}
          </ol>

          {geo && (
            <div
              className="steps-pako"
              style={{
                left: geo.pako.x,
                top: geo.pako.y,
                "--angle": `${geo.pako.angle}deg`,
              } as CSSProperties}
              aria-hidden
            >
              <Pako className="size-full text-ink" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* Small line drawings for each card, in ink with one ember accent. */

function SignInArt() {
  return (
    <svg viewBox="0 0 160 90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="30" y="14" width="100" height="62" rx="10" fill="var(--color-cream)" />
      <circle cx="58" cy="45" r="13" />
      <path d="M50 54c2-5 5-7 8-7s6 2 8 7" />
      <circle cx="58" cy="40" r="4" />
      <path d="M80 38h34M80 50h22" />
      <circle cx="124" cy="68" r="11" fill="var(--color-ember)" stroke="var(--color-ember)" />
      <path d="m119 68 4 4 7-8" stroke="var(--color-on-ember)" />
    </svg>
  );
}

function PinArt() {
  return (
    <svg viewBox="0 0 160 90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-6 80 50)">
        <rect x="48" y="24" width="64" height="56" rx="3" fill="#f5e2a0" />
        <path d="M58 46h44M58 56h36M58 66h26" />
      </g>
      {/* A pin on its way in. */}
      <path d="M86 4v12" strokeDasharray="2 4" />
      <circle cx="86" cy="24" r="6" fill="var(--color-ember)" stroke="var(--color-ember)" />
      <path d="M126 30c8 4 12 10 12 18M132 22c10 6 15 14 15 24" opacity="0.5" />
    </svg>
  );
}

function WallArt() {
  return (
    <svg viewBox="0 0 160 90" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="62" y="14" width="36" height="44" rx="2" fill="var(--color-cream)" />
      <circle cx="80" cy="30" r="8" />
      <path d="M70 50c3-6 6-8 10-8s7 2 10 8" />
      <rect x="18" y="22" width="30" height="26" rx="2" fill="#f5e2a0" transform="rotate(-6 33 35)" />
      <rect x="112" y="18" width="30" height="26" rx="2" fill="#dcc29c" transform="rotate(5 127 31)" />
      <rect x="26" y="58" width="30" height="24" rx="2" fill="var(--color-cream)" transform="rotate(4 41 70)" />
      <rect x="106" y="56" width="30" height="24" rx="2" fill="var(--color-ink)" transform="rotate(-4 121 68)" />
      <path d="M68 74h24" />
      <path d="M86 70l6 4-6 4" />
    </svg>
  );
}
