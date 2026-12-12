"use client";

import type { CSSProperties, ReactNode } from "react";
import { BackHome } from "./BackHome";
import { StringBoard } from "./StringBoard";

/*
 * "How it works", as three index cards pinned on another part of the wall,
 * tied pin to pin with a string like a planning board. When the section
 * scrolls into view the cards pin up one by one and the string draws across.
 * Pako comes along when you open it, and has a word about each card.
 */

const STEPS: { title: string; body: string; tilt: number; art: ReactNode; pako: string }[] = [
  {
    title: "Sign in",
    body: "Quick and easy. Then you can pin notes for anyone, and open your own wall.",
    tilt: -2.5,
    art: <SignInArt />,
    pako: "Step one: sign in.",
  },
  {
    title: "Pin on anyone's wall",
    body: "A message, a comment, what kind of person they are, or a thank-you. Sign it with your name, or stay anonymous.",
    tilt: 2,
    art: <PinArt />,
    pako: "Then pin notes for friends.",
  },
  {
    title: "Open your own wall",
    body: "Choose your photo and style, then share your link or put it in your bio.",
    tilt: -1.5,
    art: <WallArt />,
    pako: "And open your own wall!",
  },
];

export function HowItWorks() {
  return (
    <div className="steps-region">
      <div>
        <h2 id="how-title" tabIndex={-1} data-spot="how-title" data-say="This is how it works!" className="tape-label font-display text-4xl font-bold tracking-tight">
          How it works
        </h2>
        <BackHome />

        <StringBoard className="steps-board" tilts={STEPS.map((s) => s.tilt)} pinY={15}>
          <ol className="relative grid grid-cols-3 gap-10">
            {STEPS.map((s, i) => (
              <li
                key={s.title}
                className="step-card"
                data-spot={`how-${i}`}
                data-say={s.pako}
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
        </StringBoard>
      </div>
    </div>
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
