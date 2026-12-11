"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";
import { HowItWorks } from "./HowItWorks";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { PakoProfile } from "./PakoProfile";
import { PakoWings } from "./PakoWings";
import { NOTES, PHOTO_LINES } from "./heroNotes";
import { AboutRegion, PricingRegion } from "./WallRegions";

/*
 * The whole site is one wall. Home is the middle: Pako's photo with friends'
 * notes pinned around it, and Pako flying from note to note having his say
 * about each (click a note and he flies straight to it). How it works,
 * Pricing and About are pinned up on far-off parts of the same wall, in a
 * different place on every visit. The wall stays still; it only moves when
 * the nav sends you to another section, gliding across to it.
 */

/** The wall's fixed zoom on wide screens. */
const ZOOM_WIDE = 1.15;
/** On phones the wall shows at 1×, so the notes fit around the photo. */
const ZOOM_NARROW = 1;
/** Dot spacing on screen, px: kept wide so the dots read clearly. */
const GRID_WIDE = 36;
const GRID_NARROW = 26;
/** Where the photo's centre sits on the wall. */
const PHOTO: [number, number] = [0, -30];
const PHOTO_TILT = -2;
/** Pako's size on the wall, px. */
const PAKO = 46;
/** How long he talks: a beat, plus time to read the line. */
const talkFor = (text: string) => 1500 + text.length * 48;

/** A step of Pako's walk-through: where he stands and what he says. */
type Beat = { spot: string; text: string; cta?: boolean };

/*
 * When the site opens, Pako walks you through what Pinnly is, from his own
 * wall: his profile, the kinds of notes people leave, and the button to get
 * a wall of your own. Then he wanders the notes on his own.
 * It uses the notes nearest the photo, so they're on screen even on small
 * screens: 0 Mama (a message), 1 Kyle (a comment), 4 Paolo (how they see
 * you), 5 Lola (thanks).
 */
const TOUR: Beat[] = [
  { spot: "photo", text: "Welcome to my wall!" },
  { spot: "photo", text: "This is my profile. Handsome, I know." },
  { spot: "0", text: "Friends pin messages for me, like this one from Mama." },
  { spot: "1", text: "Or a comment about me. Kyle gets it." },
  { spot: "4", text: "They say how they see me, and what they like about me." },
  { spot: "5", text: "Sometimes it's just a thank-you. Lola's are the sweetest." },
  { spot: "photo", text: "Pinnly lets the people who know you say who you are." },
  { spot: "photo", text: "You can have a wall too. Tap Get started!", cta: true },
];

type Section = "home" | "how-it-works" | "pricing" | "about";

/** The nav's paper slips; each sits at its own slight angle. */
const NAV: { label: string; id: Section; tilt: number }[] = [
  { label: "Home", id: "home", tilt: 1 },
  { label: "How it works", id: "how-it-works", tilt: -2 },
  { label: "Pricing", id: "pricing", tilt: 1.5 },
  { label: "About", id: "about", tilt: -1 },
];

/** Far-off spots on the wall, in wall px; the sections are dealt among them. */
const SLOTS: [number, number][] = [
  [2300, -1250],
  [-2350, -1050],
  [2150, 1500],
  [-2100, 1600],
  [250, -2500],
  [-400, 2600],
];
/** On phones the wall is shown at 1×, so the trips are shorter. */
const NARROW_REACH = 0.55;
/** How long the glide to another section takes, ms. */
const GLIDE = 1400;

const isSection = (s: string): s is Section =>
  s === "home" || s === "how-it-works" || s === "pricing" || s === "about";

type Point = { x: number; y: number };

export function HeroWall() {
  const [narrow, setNarrow] = useState(false);
  const birdRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState<Record<Exclude<Section, "home">, number>>({
    "how-it-works": 0,
    pricing: 1,
    about: 2,
  });
  const [vw, setVw] = useState(1280);
  /** The point of the wall in the middle of the screen, in wall px. */
  const camRef = useRef({ x: 0, y: 0 });
  const hereRef = useRef<Section>("home");
  const glideRef = useRef(0);
  const visitRef = useRef<(spot: string) => void>(() => {});

  const zoom = narrow ? ZOOM_NARROW : ZOOM_WIDE;
  const grid = narrow ? GRID_NARROW : GRID_WIDE;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const size = () => setVw(window.innerWidth);
    size();
    window.addEventListener("resize", size);
    // Deal the sections out to far-off spots, differently each visit.
    const deal = () => {
      const order = SLOTS.map((_, i) => i).sort(() => Math.random() - 0.5);
      setSlots({ "how-it-works": order[0], pricing: order[1], about: order[2] });
    };
    deal();
    return () => {
      mq.removeEventListener("change", sync);
      window.removeEventListener("resize", size);
    };
  }, []);

  /** Where a section's middle is on the wall. */
  const spotOf = (id: Section): { x: number; y: number } => {
    if (id === "home") return { x: 0, y: 0 };
    const [x, y] = SLOTS[slots[id]];
    const k = narrow ? NARROW_REACH : 1;
    return { x: x * k, y: y * k };
  };
  /** Where to point the camera to show a section: centred, or, when it is
      taller than the screen, with its top just under the nav. */
  const viewOf = (id: Section) => {
    const p = spotOf(id);
    if (id === "home") return p;
    const h = document.getElementById(id)?.offsetHeight ?? 0;
    const room = window.innerHeight - 90;
    if (h * zoom > room) return { x: p.x, y: p.y - h / 2 + (window.innerHeight / 2 - 80) / zoom };
    return { x: p.x, y: p.y - 30 / zoom };
  };
  // Kept current for the effects and handlers below.
  const spotRef = useRef(viewOf);
  useEffect(() => {
    spotRef.current = viewOf;
  });

  /** Point the camera at a spot on the wall: the canvas and its dots move together. */
  const aim = (c: { x: number; y: number }) => {
    camRef.current = c;
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    canvas.style.transform = `translate(${-c.x * zoom}px, ${-c.y * zoom}px) scale(${zoom})`;
    frame.style.backgroundPosition = `calc(50% - ${c.x * zoom}px) calc(50% - ${c.y * zoom}px)`;
  };
  const aimRef = useRef(aim);
  useEffect(() => {
    aimRef.current = aim;
  });

  // Only the camera moves the wall. The browser would otherwise scroll the
  // clipped frame itself to reach a section named in the address or a
  // focused heading, so undo any such scroll at once.
  useEffect(() => {
    const frame = frameRef.current;
    const shell = frame?.parentElement;
    if (!frame || !shell) return;
    const pin = () => {
      for (const el of [frame, shell]) {
        if (el.scrollTop || el.scrollLeft) el.scrollTo(0, 0);
      }
    };
    pin();
    frame.addEventListener("scroll", pin);
    shell.addEventListener("scroll", pin);
    return () => {
      frame.removeEventListener("scroll", pin);
      shell.removeEventListener("scroll", pin);
    };
  }, []);

  // Keep looking at the current section when the zoom or layout changes, and
  // open straight onto a section named in the address.
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (hereRef.current === "home" && isSection(hash)) hereRef.current = hash;
    aimRef.current(spotRef.current(hereRef.current));
  }, [zoom, slots]);

  /** Glide across the wall to a section. */
  const go = (id: Section, push = true) => {
    cancelAnimationFrame(glideRef.current);
    hereRef.current = id;
    if (push) window.history.pushState(null, "", id === "home" ? "/" : `#${id}`);
    const from = { ...camRef.current };
    const to = viewOf(id);
    const done = () => document.getElementById(`${id === "home" ? "hero" : id.split("-")[0]}-title`)?.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      aim(to);
      return done();
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / GLIDE);
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      aim({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
      if (k < 1) glideRef.current = requestAnimationFrame(step);
      else done();
    };
    glideRef.current = requestAnimationFrame(step);
  };

  // Pako's rounds. Everything here moves elements directly, off React's
  // render, so his flight stays smooth while the wall is dragged.
  useEffect(() => {
    const bird = birdRef.current;
    const bubble = bubbleRef.current;
    const canvas = canvasRef.current;
    if (!bird || !bubble || !canvas) return;
    const spotEl = (spot: string) => canvas.querySelector<HTMLElement>(`[data-spot="${spot}"]`);
    const head = bird.querySelector<SVGGElement>(".pako-head");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let gen = 0;
    let raf = 0;
    let timers: number[] = [];
    let pos: Point = { x: 0, y: 0 };
    let facing = 1;
    let history: string[] = [];
    let active: HTMLElement | null = null;

    const center = (spot: string): [number, number] => {
      if (spot === "photo") return PHOTO;
      const n = NOTES[Number(spot)];
      return narrow ? n.narrow : n.wide;
    };
    const tilt = (spot: string) => (spot === "photo" ? PHOTO_TILT : NOTES[Number(spot)].tilt);

    /** Where Pako stands on a spot: its top edge, a little right of the pin. */
    const perchOf = (spot: string): Point => {
      const el = spotEl(spot);
      const [cx, cy] = center(spot);
      const h = el?.offsetHeight ?? 120;
      const w = el?.offsetWidth ?? 140;
      const dx = w * 0.2;
      const t = (tilt(spot) * Math.PI) / 180;
      return {
        x: cx + dx * Math.cos(t) + (h / 2) * Math.sin(t),
        y: cy + dx * Math.sin(t) - (h / 2) * Math.cos(t) + 1,
      };
    };

    const place = (p: Point, lean = 0) => {
      pos = p;
      bird.style.transform = `translate(${p.x - PAKO / 2}px, ${p.y - PAKO * 0.775}px)`;
      bird.style.setProperty("--facing", String(facing));
      bird.style.setProperty("--lean", `${lean}deg`);
    };

    const clear = () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      timers = [];
    };
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

    const cta = canvas.querySelector<HTMLElement>(".wall-cta");
    const hush = () => {
      cta?.classList.remove("is-calling");
      bubble.classList.remove("is-on");
      active?.removeAttribute("data-active");
      active = null;
    };

    const say = (spot: string, text: string) => {
      const el = spotEl(spot);
      active = el;
      el?.setAttribute("data-active", "");
      // Speak toward the middle of the screen, so the bubble stays in view.
      // Judged on the wall (home's middle is x 0), not the screen, so it
      // holds while the camera is off at another section.
      const left = pos.x > 0;
      // He turns to the bubble's side to talk.
      facing = left ? -1 : 1;
      place(pos);
      bubble.textContent = text;
      bubble.classList.toggle("is-left", left);
      // Above his head, unless that would tuck it under the nav: then below.
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const headTop = bird.getBoundingClientRect().top;
      const below = headTop - bubble.offsetHeight * z < 84;
      bubble.classList.toggle("is-below", below);
      const y = below ? pos.y + 4 : pos.y - PAKO * 0.62;
      bubble.style.transform = `translate(${pos.x + (left ? -PAKO * 0.45 : PAKO * 0.45)}px, ${y}px)`;
      bubble.classList.add("is-on");
      head?.animate(
        [{ transform: "rotate(0)" }, { transform: "rotate(20deg)", offset: 0.4 }, { transform: "rotate(0)" }],
        { duration: 420, easing: "ease-in-out" },
      );
    };

    /** A spot whose whole card is on screen, below the nav. */
    const inView = (spot: string) => {
      const r = spotEl(spot)?.getBoundingClientRect();
      return !!r && r.left > 8 && r.right < window.innerWidth - 8 && r.top > 90 && r.bottom < window.innerHeight - 8;
    };

    const pickNext = () => {
      const spots = ["photo", ...NOTES.map((_, i) => String(i))];
      const seen = spots.filter(inView);
      const fresh = seen.filter((s) => !history.includes(s));
      const pool = fresh.length ? fresh : seen.filter((s) => s !== history[history.length - 1]);
      if (!pool.length) return "photo";
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const line = (spot: string) =>
      spot === "photo"
        ? PHOTO_LINES[Math.floor(Math.random() * PHOTO_LINES.length)]
        : NOTES[Number(spot)].pako;

    /** Fly in an arc from where he is now to the spot, then have his say. */
    const visit = (spot: string, text = line(spot), then?: () => void, calling = false) => {
      const g = ++gen;
      clear();
      hush();
      history = [...history, spot].slice(-3);
      const from = { ...pos };
      const to = perchOf(spot);
      const dist = Math.hypot(to.x - from.x, to.y - from.y);

      const land = () => {
        if (g !== gen) return;
        bird.classList.remove("is-flying");
        place(to);
        say(spot, text);
        if (calling) cta?.classList.add("is-calling");
        later(() => {
          hush();
          later(then ?? (() => visit(pickNext())), 650);
        }, talkFor(text) + (calling ? 1200 : 0));
      };

      if (still || dist < 2) return land();

      if (Math.abs(to.x - from.x) > 4) facing = to.x > from.x ? 1 : -1;
      bird.classList.add("is-flying");
      const ctrl = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 50 - dist * 0.18 };
      const ms = Math.min(1500, Math.max(650, dist * 1.7));
      const t0 = performance.now();
      const step = (now: number) => {
        if (g !== gen) return;
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        const u = 1 - e;
        const p = {
          x: u * u * from.x + 2 * u * e * ctrl.x + e * e * to.x,
          y: u * u * from.y + 2 * u * e * ctrl.y + e * e * to.y,
        };
        // Lean into the flight, levelling out to land.
        place(p, Math.sin(k * Math.PI) * 10);
        if (k < 1) raf = requestAnimationFrame(step);
        else land();
      };
      raf = requestAnimationFrame(step);
    };
    visitRef.current = visit;

    // He waits on his photo until the intro is over, then walks you through.
    place(perchOf("photo"));
    const tour = (n: number) => {
      const beat = TOUR[n];
      if (!beat) return visit(pickNext());
      visit(beat.spot, beat.text, () => tour(n + 1), beat.cta);
    };
    const begin = () => later(() => tour(0), 500);
    if (document.documentElement.dataset.revealed !== undefined) begin();
    else {
      window.addEventListener("pinnly:revealed", begin, { once: true });
      later(begin, 6000);
    }

    return () => {
      gen++;
      clear();
      window.removeEventListener("pinnly:revealed", begin);
      bird.classList.remove("is-flying");
    };
  }, [narrow]);

  // The address bar and the Back button move the camera too.
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    const follow = () => {
      const hash = window.location.hash.slice(1);
      goRef.current(isSection(hash) ? hash : "home", false);
    };
    window.addEventListener("hashchange", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
    };
  }, []);

  // Click a note (or the photo) and Pako flies straight over to it.
  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const spot = (e.target as HTMLElement).closest<HTMLElement>("[data-spot]")?.dataset.spot;
    if (spot) visitRef.current(spot);
  };

  const frameStyle = { backgroundSize: `${grid}px ${grid}px` } as CSSProperties;
  const regionAt = (id: Section, width: number) => {
    const p = spotOf(id);
    return { left: p.x, top: p.y, width } as CSSProperties;
  };
  /** How wide a section's content can be and still fit on screen. */
  const fit = (max: number) => Math.max(280, Math.min(max, vw / zoom - 48));

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <div
        className="wall-frame"
        ref={frameRef}
        style={frameStyle}
        onClick={onClick}
        role="region"
        aria-label="A sample wall"
      >
        <div ref={canvasRef} className="wall-canvas">
          <figure
            data-spot="photo"
            className="wall-photo"
            style={{ left: PHOTO[0], top: PHOTO[1], "--tilt": `${PHOTO_TILT}deg` } as CSSProperties}
          >
            <PakoProfile className="block size-[160px]" />
            <figcaption className="font-display text-lg font-bold tracking-tight">pako</figcaption>
          </figure>

          {/* The one way in: signs you up, or in if you already have a wall. */}
          <button
            type="button"
            className="wall-cta"
            style={{ top: narrow ? 194 : 176 }}
          >
            Get started
          </button>

          <h1
            id="hero-title"
            tabIndex={-1}
            className="wall-title font-display font-bold tracking-tight"
            style={{ top: narrow ? 108 : 104 }}
          >
            Your Personal Wall for Everyone&apos;s Words
          </h1>

          {NOTES.map((n, i) => {
            const [x, y] = narrow ? n.narrow : n.wide;
            return (
              <figure
                key={n.author}
                data-spot={i}
                className={`wall-note wall-note-${n.color}`}
                style={{ left: x, top: y, "--tilt": `${n.tilt}deg` } as CSSProperties}
              >
                <blockquote>{n.message}</blockquote>
                <figcaption>— {n.author}</figcaption>
              </figure>
            );
          })}

          <section id="how-it-works" className="wall-region" style={regionAt("how-it-works", fit(1000))} aria-labelledby="how-title">
            <HowItWorks />
          </section>
          <section id="pricing" className="wall-region" style={regionAt("pricing", fit(460))} aria-labelledby="pricing-title">
            <PricingRegion />
          </section>
          <section id="about" className="wall-region" style={regionAt("about", fit(460))} aria-labelledby="about-title">
            <AboutRegion />
          </section>

          <div ref={bubbleRef} className="pako-bubble" aria-hidden />
          <div ref={birdRef} className="hero-pako" aria-hidden>
            <div className="hero-pako-body">
              <PakoWings />
              <Pako className="relative size-full text-ink" />
            </div>
          </div>
        </div>
      </div>

      <nav className="wall-nav" aria-label="Main">
        <Link
          href="/"
          aria-label="Pinnly home"
          data-intro-target
          onClick={(e) => {
            e.preventDefault();
            go("home");
          }}
        >
          <Logo className="text-3xl sm:text-5xl" />
        </Link>
        {/* Slips of white paper taped to the wall. */}
        <ul className="nav-slips">
          {NAV.map((item) => (
            <li key={item.id}>
              <a
                href={item.id === "home" ? "/" : `#${item.id}`}
                className="nav-slip"
                style={{ "--tilt": `${item.tilt}deg` } as CSSProperties}
                onClick={(e) => {
                  e.preventDefault();
                  go(item.id);
                }}
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
