"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Logo } from "./Logo";
import { loadPhoto, NEW_WALL, type NewWall } from "./newWall";
import { Pako } from "./Pako";
import { PakoWings } from "./PakoWings";

/*
 * A new wall, right after sign-up. First it's put up (Pako busy, a string of
 * pins drawing across), then the sheet over it lifts away and your photo
 * pins up in the middle. Then Pako offers a quick tour of it, or you skip.
 *
 * Accounts aren't open yet, so the wall comes from this tab (see newWall).
 */

type Phase = "preparing" | "reveal" | "ask" | "tour" | "done";

const STEPS = ["Putting up your wall…", "Hanging your photo…", "Sharpening the pins…", "Your wall is ready!"];
const STEP_MS = 950;

const PAKO = 46;
const talkFor = (text: string) => 1500 + text.length * 48;

/** Empty places around the photo where friends' notes will go. */
const SLOTS: { x: number; y: number; tilt: number; wide?: boolean }[] = [
  { x: -0.3, y: -0.2, tilt: -3 },
  { x: 0.3, y: -0.16, tilt: 2.5, wide: true },
  { x: -0.28, y: 0.22, tilt: 2, wide: true },
  { x: 0.29, y: 0.25, tilt: -2 },
];

export function MyWall() {
  const [wall, setWall] = useState<NewWall | null | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>("preparing");
  const [step, setStep] = useState(0);
  const [copied, setCopied] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const birdRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  // The wall from sign-up. Read once the page is in the browser.
  useEffect(() => {
    const raw = sessionStorage.getItem(NEW_WALL);
    let parsed: NewWall | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as NewWall) : null;
    } catch {
      parsed = null;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage exists only after mount
    setWall(parsed);
  }, []);

  // The photo, at full quality, from IndexedDB.
  useEffect(() => {
    if (!wall?.hasPhoto) return;
    let url = "";
    let live = true;
    loadPhoto()
      .then((blob) => {
        if (!blob || !live) return;
        url = URL.createObjectURL(blob);
        setPhoto(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [wall]);

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  // Preparing: the lines tick through, then the sheet lifts.
  useEffect(() => {
    if (!wall) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ids = STEPS.map((_, i) => window.setTimeout(() => setStep(i), still ? 0 : i * STEP_MS));
    const reveal = window.setTimeout(() => setPhase("reveal"), still ? 200 : STEPS.length * STEP_MS + 300);
    const ask = window.setTimeout(() => setPhase("ask"), still ? 300 : STEPS.length * STEP_MS + 1900);
    return () => [...ids, reveal, ask].forEach(clearTimeout);
  }, [wall]);

  /** Pako flies to stand on top of an element (or hovers over a point), and maybe says something. */
  const flyTo = (target: Element | null, text?: string, then?: () => void) => {
    const bird = birdRef.current;
    const bubble = bubbleRef.current;
    if (!bird || !bubble || !target) return;
    const r = target.getBoundingClientRect();
    const x = r.left + r.width * 0.78;
    const y = r.top; // his feet on its top edge
    const was = bird.getBoundingClientRect();
    const fromX = was.left + PAKO / 2;
    if (Math.abs(x - fromX) > 4) bird.style.setProperty("--facing", x > fromX ? "1" : "-1");
    bubble.classList.remove("is-on");
    bird.classList.add("is-flying");
    bird.style.transform = `translate(${x - PAKO / 2}px, ${y - PAKO * 0.775}px)`;
    const ms = Math.min(1300, Math.max(600, Math.hypot(x - fromX, y - was.top) * 1.6));
    bird.style.transitionDuration = `${ms}ms`;
    later(() => {
      bird.classList.remove("is-flying");
      if (!text) return then?.();
      const left = x > window.innerWidth / 2;
      bubble.textContent = text;
      bubble.classList.toggle("is-left", left);
      bubble.style.transform = `translate(${x + (left ? -PAKO * 0.3 : PAKO * 0.3)}px, ${y - PAKO * 0.62}px)`;
      bubble.classList.add("is-on");
      later(() => {
        bubble.classList.remove("is-on");
        then?.();
      }, talkFor(text));
    }, ms);
  };

  // Asking: he lands on the question note.
  useEffect(() => {
    if (phase !== "ask") return;
    // Once the note has finished pinning up, so he lands on where it stays.
    const t = window.setTimeout(
      () => flyTo(document.querySelector(".mywall-ask"), "Hi! I'm Pako. Welcome to your wall!"),
      500,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => () => clearTimers(), []);

  const tour = () => {
    if (!wall) return;
    // Whatever he was saying stops: the tour starts now.
    clearTimers();
    bubbleRef.current?.classList.remove("is-on");
    setPhase("tour");
    const beats: [string, string][] = [
      [".mywall-photo", `This is you, ${wall.name.split(" ")[0] || "friend"}, right in the middle of your wall.`],
      [".mywall-handle", `And this is your wall's address: @${wall.username}.`],
      [".mywall-share", "Share your link. Friends use it to pin notes for you."],
      [".mywall-slot", "Their notes pin up around you. Move them wherever you like."],
      [".mywall-photo", "That's the tour! I'll be around."],
    ];
    const run = (i: number) => {
      if (i >= beats.length) return setPhase("done");
      flyTo(document.querySelector(beats[i][0]), beats[i][1], () => run(i + 1));
    };
    // Let the ask note go first.
    later(() => run(0), 120);
  };

  const skip = () => {
    clearTimers();
    bubbleRef.current?.classList.remove("is-on");
    setPhase("done");
    later(() => flyTo(document.querySelector(".mywall-photo"), "Okay! I'll be right here."), 80);
  };

  const share = async () => {
    if (!wall) return;
    const link = `${window.location.origin}/@${wall.username}`;
    try {
      if (navigator.share) await navigator.share({ title: "Pin a note on my wall", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        later(() => setCopied(false), 2000);
      }
    } catch {
      /* closed the share sheet */
    }
  };

  if (wall === undefined) return <div className="mywall" />;

  if (!wall) {
    return (
      <div className="mywall grid place-items-center p-6">
        <div className="join-card max-w-sm text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight">No wall here yet</h1>
          <p className="mt-2 text-ink-soft">Make one first. It only takes a minute.</p>
          <Link href="/" className="join-submit mt-5 inline-block">
            Back to Pinnly
          </Link>
        </div>
      </div>
    );
  }

  const shown = phase !== "preparing";

  return (
    <div className={`mywall ${shown ? "is-shown" : ""} ${phase === "ask" ? "is-asking" : ""}`}>
      <nav className="mywall-nav">
        <Link href="/" aria-label="Pinnly home">
          <Logo className="text-3xl sm:text-4xl" />
        </Link>
      </nav>

      <main className="mywall-board" aria-label={`@${wall.username}'s wall`}>
        {SLOTS.map((s, i) => (
          <div
            key={i}
            className={`mywall-slot ${s.wide ? "is-wide" : ""}`}
            style={{ "--x": s.x, "--y": s.y, "--tilt": `${s.tilt}deg`, "--i": i } as CSSProperties}
          >
            A friend&apos;s note will pin here
          </div>
        ))}

        <div className="mywall-center">
          <figure className="mywall-photo">
            <div className="mywall-photo-img">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="" />
              ) : (
                <span aria-hidden>{(wall.name || wall.username).charAt(0).toUpperCase()}</span>
              )}
            </div>
            <figcaption className="mywall-handle font-display text-lg font-bold tracking-tight">@{wall.username}</figcaption>
          </figure>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight">{wall.name}</h1>
          <button type="button" className="mywall-share join-submit" onClick={share}>
            {copied ? "Link copied!" : "Share my wall"}
          </button>
        </div>
      </main>

      {phase === "ask" && (
        <div className="mywall-ask join-card" role="dialog" aria-label="Tour">
          <p className="font-display text-xl font-bold tracking-tight">Welcome to your wall!</p>
          <p className="mt-1 text-sm text-ink-soft">Want me to show you around? It&apos;s quick.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
            <button type="button" className="join-submit" onClick={tour}>
              Show me around
            </button>
            <button type="button" className="join-link" onClick={skip}>
              Skip for now
            </button>
          </div>
        </div>
      )}
      {phase === "tour" && (
        <button type="button" className="mywall-skip" onClick={skip}>
          Skip tour
        </button>
      )}

      {/* Putting it up: a sheet over the wall that lifts away when it's ready. */}
      <div className={`mywall-sheet ${phase === "preparing" ? "" : "is-off"}`} aria-live="polite">
        <div className="hero-pako-body is-flying mywall-busy" aria-hidden>
          <PakoWings />
          <Pako className="relative size-full text-ink" />
        </div>
        <svg className="mywall-string" viewBox="0 0 240 40" aria-hidden>
          <path d="M10 12 Q65 32 120 12 Q175 32 230 12" pathLength={100} style={{ "--n": step } as CSSProperties} />
          {[10, 120, 230].map((x, i) => (
            <circle key={x} cx={x} cy="12" r="6" className={step >= i ? "is-in" : ""} />
          ))}
        </svg>
        <p className="font-display text-xl font-bold tracking-tight">{STEPS[step]}</p>
      </div>

      <div ref={birdRef} className="mywall-pako" aria-hidden>
        <div className="hero-pako-body">
          <PakoWings />
          <Pako className="relative size-full text-ink" />
        </div>
      </div>
      <div ref={bubbleRef} className="pako-bubble" aria-hidden />
    </div>
  );
}
