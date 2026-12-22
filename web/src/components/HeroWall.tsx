"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { gust, sway } from "@/lib/wind";
import { HowItWorks } from "./HowItWorks";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { PakoProfile } from "./PakoProfile";
import { PakoWings } from "./PakoWings";
import { NOTES, PHOTO_LINES } from "./heroNotes";
import { ANNOYED, FURIOUS, GRABBED, INTRODUCTIONS, RELEASED, STRUGGLE, pick } from "./pakoLines";
import { AboutRegion, PricingRegion } from "./WallRegions";
import { JoinRegion } from "./JoinRegion";
import { WALL_HOME } from "./BackHome";

/*
 * The whole site is one wall. Home is the middle: Pako's photo with friends'
 * notes pinned around it, and Pako flying from note to note having his say
 * about each (click a note and he flies straight to it). How it works,
 * Pricing and About are pinned up on far-off parts of the same wall, in a
 * different place on every visit. The nav glides the wall across to a
 * section; within one, you can drag the wall (or scroll it with the mouse
 * wheel or two fingers on a trackpad) to see the rest of it, up to a border. Push past the border and Pako flies over the nav, setting
 * its paper slips fluttering, to hint that there's more of the wall there.
 * Things on the wall flutter in the air Pako makes as he flies past.
 * Pako follows you to each section and gives it a short tour, a word on
 * each card, then sits quietly so he doesn't cover what you're reading.
 * Pako himself can be tapped (he gets dramatic about it) or picked up and
 * dragged around (he gets more dramatic about that), as on the portfolio.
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
 * screens: 0 Mama (a message), 1 Jepoy (a comment), 4 Anton (how they see
 * you), 5 Lola (thanks).
 */
const TOUR: Beat[] = [
  { spot: "photo", text: "Welcome to my wall!" },
  { spot: "photo", text: "This is my profile. Handsome, I know." },
  { spot: "0", text: "Friends pin messages for me, like this one from Mama." },
  { spot: "1", text: "Or a comment about me. Jepoy gets it." },
  { spot: "4", text: "They say how they see me, and what they like about me." },
  { spot: "5", text: "Sometimes it's just a thank-you. Lola's are the sweetest." },
  { spot: "photo", text: "Pinnly lets the people who know you say who you are." },
  { spot: "photo", text: "You can have a wall too. Tap Get started!", cta: true },
];

type Section = "home" | "how-it-works" | "pricing" | "about" | "join";

/** The nav's paper slips; each sits at its own slight angle. */
/** Sections that, on a phone, show their cards one at a time to swipe
    through, under a label that stays put. `spot` names Pako's perches on
    the cards: `${spot}-0`, `${spot}-1`, ... */
const CAROUSELS: Partial<Record<Section, { cards: string; label: string; spot: string }>> = {
  "how-it-works": { cards: ".step-card", label: "how-title", spot: "how" },
  pricing: { cards: ".price-card", label: "pricing-title", spot: "price" },
  about: { cards: ".about-card", label: "about-title", spot: "about" },
};

/**
 * A card's lower part flaps, like paper lifted by a draft: the top edge, pin
 * and all, holds still while the bottom reaches `side` (-1 left, 1 right)
 * toward the card in view (a skew anchored at the top edge). One smooth,
 * dying swing, sampled finely so it flows instead of stopping at each
 * keyframe.
 */
function flap(el: HTMLElement, side: number) {
  const [, oy] = getComputedStyle(el).transformOrigin.split(" ").map(parseFloat);
  const skew = (deg: number) => `translateY(${-oy}px) skewX(${deg}deg) translateY(${oy}px)`;
  const frames = Array.from({ length: 61 }, (_, i) => {
    const t = i / 60;
    return { transform: skew(side * 21 * Math.exp(-2.2 * t) * Math.sin(2 * Math.PI * t)) };
  });
  el.animate(frames, { id: "flap", duration: 2200, easing: "linear", composite: "add" });
}

/** Settle a carousel section's flapping cards (or just `only`) back to still, quickly but smoothly. */
function stillFlaps(id: Section, only?: Element) {
  const car = CAROUSELS[id];
  if (!car) return;
  for (const el of document.querySelectorAll(`#${id} ${car.cards}`)) {
    if (only && el !== only) continue;
    for (const a of el.getAnimations()) {
      if (a.id === "flap" && a.playState === "running") a.updatePlaybackRate(-4);
    }
  }
}

/** The logo takes you home, so the slips are only for the other sections. */
const NAV: { label: string; id: Exclude<Section, "home" | "join">; tilt: number }[] = [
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
/** How long the glide to another section takes, ms. */
const GLIDE = 1400;

const isSection = (s: string): s is Section =>
  s === "home" || s === "how-it-works" || s === "pricing" || s === "about" || s === "join";

type Point = { x: number; y: number };
/** What hangs on the wall and swings in the air Pako makes. */
const SWAYS = ".wall-photo-paper, .step-card, .region-card";
/** How far the camera may wander in a section, in wall px. */
type Range = { x0: number; x1: number; y0: number; y1: number };
/** A pan in progress: by one finger or the mouse, or several fingers at once
    (the wall follows their middle point). */
type Drag = {
  pts: Map<number, { x: number; y: number }>;
  sx: number;
  sy: number;
  cam: Point;
  range: Range;
  moved: boolean;
  /** Swiping through How it works' cards on a phone, sideways only. */
  carousel: boolean;
  /** How fast the camera was going sideways, wall px a second. */
  vx: number;
  lx: number;
  lt: number;
};
const middleOf = (pts: Map<number, { x: number; y: number }>) => {
  let x = 0;
  let y = 0;
  for (const p of pts.values()) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.size, y: y / pts.size };
};
/** On a phone the home wall is centred on the photo, the headline and the
    button, a little low to clear the nav. */
const HOME_NARROW = { x: 0, y: 22 };
/**
 * On a phone the notes sit closer in around the photo. Of the ring nearest
 * it: the two above move up and in, filling the gap over the photo; the two
 * beside it keep a little room from it; the two under the headline drop a
 * little, as it takes two lines there.
 */
const narrowSpot = ([x, y]: [number, number]): [number, number] => {
  const side = Math.sign(x);
  if (Math.abs(x) >= 200) return [Math.round(x * 0.95), y];
  if (y < -100) return [side * 128, y - 42];
  if (y < 100) return [side * 186, y];
  return [Math.round(x * 0.88), y + 26];
};

/** Past the border the wall still gives, but only a little. */
const rubber = (v: number, lo: number, hi: number) =>
  v < lo ? lo - (lo - v) * 0.35 : v > hi ? hi + (v - hi) * 0.35 : v;
const clampTo = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A point along a smooth curve through `pts` (Catmull-Rom), u in 0..1 by distance. */
function along(pts: Point[], u: number): Point {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y) || 1);
  const total = lens.reduce((a, b) => a + b, 0);
  let d = u * total;
  let i = 0;
  while (i < lens.length - 1 && d > lens[i]) d -= lens[i++];
  const t = Math.min(1, d / lens[i]);
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const c = (a: number, b: number, e: number, f: number) =>
    0.5 * (2 * b + (-a + e) * t + (2 * a - 5 * b + 4 * e - f) * t * t + (-a + 3 * b - 3 * e + f) * t * t * t);
  return { x: c(p0.x, p1.x, p2.x, p3.x), y: c(p0.y, p1.y, p2.y, p3.y) };
}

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
    join: 3,
  });
  /** The point of the wall in the middle of the screen, in wall px. */
  const camRef = useRef({ x: 0, y: 0 });
  const hereRef = useRef<Section>("home");
  const glideRef = useRef(0);
  const visitRef = useRef<(spot: string) => void>(() => {});
  const hintRef = useRef<() => void>(() => {});
  const followRef = useRef<(id: Section) => void>(() => {});
  const pinRef = useRef<() => void>(() => {});
  const hintBirdRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const draggedRef = useRef(false);
  const hintAtRef = useRef(0);
  /** The ease back after a pan, so a new touch can stop it. */
  const settleRef = useRef(0);
  /** On a phone: the How it works card in view, and where the cards' middles
      are on the wall (measured when the section is shown). */
  const cardRef = useRef(0);
  const cardsRef = useRef<Partial<Record<Section, number[]>>>({});
  /** Sends Pako to the How it works card in view (set by his effect). */
  const toCardRef = useRef<(i: number) => void>(() => {});
  /** When the visitor last touched the wall: the next card won't peek right after. */
  const touchedRef = useRef(0);

  const zoom = narrow ? ZOOM_NARROW : ZOOM_WIDE;
  const grid = narrow ? GRID_NARROW : GRID_WIDE;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    // Deal the sections out to far-off spots, differently each visit.
    const deal = () => {
      const order = SLOTS.map((_, i) => i).sort(() => Math.random() - 0.5);
      setSlots({ "how-it-works": order[0], pricing: order[1], about: order[2], join: order[3] });
    };
    deal();
    return () => {
      mq.removeEventListener("change", sync);
    };
  }, []);

  /** Where a section's middle is on the wall. */
  const spotOf = (id: Section): { x: number; y: number } => {
    if (id === "home") return { x: 0, y: 0 };
    const [x, y] = SLOTS[slots[id]];
    return { x, y };
  };
  /** A carousel section's cards' middles across the wall, left to right. */
  const cardsX = (id: Section): number[] => {
    const c = CAROUSELS[id];
    if (!c) return [];
    const cam = camRef.current;
    const W = window.innerWidth;
    const xs = [...document.querySelectorAll<HTMLElement>(`#${id} ${c.cards}`)].map((el) => {
      const q = el.getBoundingClientRect();
      return cam.x + (q.left + q.width / 2 - W / 2) / zoom;
    });
    cardsRef.current[id] = xs;
    return xs;
  };

  /** Where to point the camera to show a section: centred, or, when it is
      taller than the screen, with its top just under the nav. */
  const viewOf = (id: Section) => {
    const p = spotOf(id);
    if (id === "home") return narrow ? HOME_NARROW : p;
    if (narrow && CAROUSELS[id]) {
      const xs = cardsX(id);
      const h = document.getElementById(id)?.offsetHeight ?? 0;
      const room = window.innerHeight - 90;
      const y = h * zoom > room ? p.y - h / 2 + (window.innerHeight / 2 - 80) / zoom : p.y - 30 / zoom;
      return { x: xs[0] ?? p.x, y };
    }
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
    // On a phone a carousel's label (and anything marked data-stay) stays
    // put while its cards swipe by: it moves along with the camera, within
    // the row of cards.
    for (const [id, car] of Object.entries(CAROUSELS)) {
      const stays = [document.getElementById(car.label), ...document.querySelectorAll<HTMLElement>(`#${id} [data-stay]`)];
      const xs = cardsRef.current[id as Section] ?? [];
      const mid = (xs[0] + xs[xs.length - 1]) / 2;
      const shift =
        narrow && xs.length > 1
          ? `${clampTo(c.x - mid, xs[0] - mid - 80, xs[xs.length - 1] - mid + 80)}px 0`
          : "";
      for (const el of stays) if (el) el.style.translate = shift;
    }
    pinRef.current();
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

  // A fresh visit (or a refresh) always starts at home, after the intro,
  // whatever section the address still names.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, "", "/");
  }, []);

  // Keep looking at the current section when the zoom or layout changes.
  useEffect(() => {
    aimRef.current(spotRef.current(hereRef.current));
  }, [zoom, slots]);

  /** Glide across the wall to a section. */
  const go = (id: Section, push = true) => {
    cancelAnimationFrame(glideRef.current);
    hereRef.current = id;
    cardRef.current = 0;
    if (push) window.history.pushState(null, "", id === "home" ? "/" : `#${id}`);
    const from = { ...camRef.current };
    const to = viewOf(id);
    followRef.current(id);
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
      else {
        glideRef.current = 0;
        done();
      }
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
      return narrow ? narrowSpot(n.wide) : n.wide;
    };
    const tilt = (spot: string) => (spot === "photo" ? PHOTO_TILT : NOTES[Number(spot)].tilt);

    /** A spot in a section, not on the home wall: a heading or a card. */
    const inSection = (spot: string) => spot !== "photo" && Number.isNaN(Number(spot));

    /** Where Pako stands on a spot: its top edge, a little right of the pin. */
    const perchOf = (spot: string): Point => {
      // Below and right of the Pinnly logo in the nav (which stays put on
      // screen), low enough that his bubble clears the logo and he clears
      // the nav blur; he hovers there, pointing up at it.
      if (spot === "logo") {
        const r = document.querySelector('[aria-label="Pinnly home"]')?.getBoundingClientRect();
        const f = (frameRef.current ?? canvas).getBoundingClientRect();
        const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
        const cam = camRef.current;
        if (r) {
          return {
            x: cam.x + (r.right + 6 - (f.left + f.width / 2)) / z,
            y: cam.y + (r.bottom + 64 - (f.top + f.height / 2)) / z + PAKO * 0.775,
          };
        }
      }
      const el = spotEl(spot);
      if (inSection(spot) && el) {
        // From where it is on screen, back to the wall: on its top edge,
        // toward the right, out of the way of what it says.
        const r = el.getBoundingClientRect();
        const f = (frameRef.current ?? canvas).getBoundingClientRect();
        const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
        const cam = camRef.current;
        return {
          x: cam.x + (r.left + r.width * 0.82 - (f.left + f.width / 2)) / z,
          y: cam.y + (r.top + 3 - (f.top + f.height / 2)) / z,
        };
      }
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

    /** Whatever he was doing stops; that includes a trip over the nav. */
    const clear = () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      timers = [];
      if (bird.style.visibility) {
        bird.style.visibility = "";
        hintBirdRef.current?.classList.remove("is-on");
      }
    };
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));

    const cta = canvas.querySelector<HTMLElement>(".wall-cta");
    const photoPaper = canvas.querySelector<HTMLElement>(".wall-photo-paper");
    const swaying = [...canvas.querySelectorAll<HTMLElement>(SWAYS)];
    /** Anything he passes over swings in his wake, once a flight. */
    const fan = (fanned: Set<HTMLElement>, dx: number, strength: number) => {
      const b = bird.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const y = b.top + b.height / 2;
      for (const el of swaying) {
        if (fanned.has(el)) continue;
        const r = el.getBoundingClientRect();
        if (x > r.left && x < r.right && y > r.top - 10 && y < r.bottom) {
          fanned.add(el);
          gust(el, { dir: dx >= 0 ? 1 : -1, strength });
        }
      }
    };
    const hintBird = hintBirdRef.current;
    const hush = () => {
      cta?.classList.remove("is-calling");
      bubble.classList.remove("is-on");
      active?.removeAttribute("data-active");
      active = null;
    };

    /** Keeps the bubble above his head, never over what he's talking about.
        It lives above the wall and the nav, in screen space, so near the top
        it goes over the nav for a moment instead of over the note. */
    const pinBubble = () => {
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const f = (frameRef.current ?? canvas).getBoundingClientRect();
      const o = (bubble.offsetParent ?? document.body).getBoundingClientRect();
      const cam = camRef.current;
      let left = bubble.classList.contains("is-left");
      const at = (l: boolean) => f.left + f.width / 2 + (pos.x + (l ? -PAKO * 0.3 : PAKO * 0.3) - cam.x) * z;
      if (narrow) {
        // Its side may have been picked while the wall was still moving: once it
        // would run off the screen, it goes to his other side, if it fits there.
        // (It overlaps him by 14px, as in the CSS.)
        const w = bubble.offsetWidth;
        const fits = (l: boolean) => (l ? at(l) + 14 - w >= 4 && at(l) + 14 <= window.innerWidth : at(l) - 14 >= 0 && at(l) - 14 + w <= window.innerWidth - 4);
        if (!fits(left) && fits(!left)) {
          left = !left;
          bubble.classList.toggle("is-left", left);
          facing = left ? -1 : 1;
          bird.style.setProperty("--facing", String(facing));
        }
      }
      const x = at(left) - o.left;
      const y = f.top + f.height / 2 + (pos.y - PAKO * 0.62 - cam.y) * z - o.top;
      bubble.style.transform = `translate(${x}px, ${y}px)`;
    };
    // It keeps up when the wall moves under it.
    pinRef.current = () => {
      if (bubble.classList.contains("is-on")) pinBubble();
    };

    /** If the bubble would run under the nav or off the screen, ease the wall
        down a little so it fits, still above him. */
    let nudge = 0;
    const makeRoom = () => {
      const top = bubble.getBoundingClientRect().top;
      if (top >= 78 || glideRef.current || dragRef.current) return;
      // On a phone the view is the visitor's alone: they follow him by swiping.
      if (narrow) return;
      cancelAnimationFrame(nudge);
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const from = { ...camRef.current };
      const to = { x: from.x, y: from.y - (78 - top) / z };
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 450);
        const e = 1 - (1 - k) ** 3;
        aimRef.current({ x: from.x, y: from.y + (to.y - from.y) * e });
        if (k < 1) nudge = requestAnimationFrame(step);
      };
      nudge = requestAnimationFrame(step);
    };

    const say = (spot: string, text: string) => {
      const el = spotEl(spot);
      active = el;
      el?.setAttribute("data-active", "");
      // Speak toward the middle of the screen, so the bubble stays in view.
      // Judged on the wall (home's middle is x 0), not the screen, so it
      // holds while the camera is off at another section.
      let left = pos.x > 0;
      if (hereRef.current !== "home") {
        const r = bird.getBoundingClientRect();
        left = r.left + r.width / 2 > window.innerWidth / 2;
      }
      // He turns to the bubble's side to talk.
      facing = left ? -1 : 1;
      place(pos);
      bubble.textContent = text;
      bubble.classList.toggle("is-left", left);
      pinBubble();
      bubble.classList.add("is-on");
      makeRoom();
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
      // On a phone only a few notes fit on screen, and the view follows him,
      // so he hops to one of the nearest instead.
      if (narrow) {
        const near = spots
          .filter((s) => !history.includes(s))
          .map((s) => ({ s, d: Math.hypot(perchOf(s).x - pos.x, perchOf(s).y - pos.y) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 4);
        return near.length ? near[Math.floor(Math.random() * near.length)].s : "photo";
      }
      const seen = spots.filter(inView);
      const fresh = seen.filter((s) => !history.includes(s));
      const pool = fresh.length ? fresh : seen.filter((s) => s !== history[history.length - 1]);
      if (!pool.length) return "photo";
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const line = (spot: string) =>
      inSection(spot)
        ? (spotEl(spot)?.dataset.say ?? "")
        : spot === "photo"
        ? PHOTO_LINES[Math.floor(Math.random() * PHOTO_LINES.length)]
        : NOTES[Number(spot)].pako;

    /** On the home wall he wanders on to another note. In a section, once
        he's had his say, he flies under the logo to point the way home, then
        stays there, quiet, out of the way. */
    let showedHome = false;
    const roam = () => {
      if (hereRef.current === "home") visit(pickNext());
      else if (!showedHome) {
        showedHome = true;
        visit("logo", `${narrow ? "Tap" : "Click"} this to get back to my wall!`);
      }
    };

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
        // At the logo he doesn't land: he hovers, beak up toward it, bobbing
        // at it as he talks, and keeps on hovering after.
        if (spot === "logo") {
          say(spot, text);
          const t0 = performance.now();
          const bob = (now: number) => {
            if (g !== gen) return;
            const w = Math.sin((now - t0) / 260);
            facing = -1;
            place({ x: to.x - w * 2.5, y: to.y - w * 3 }, -24 + w * 4);
            pinBubble();
            raf = requestAnimationFrame(bob);
          };
          raf = requestAnimationFrame(bob);
          later(hush, talkFor(text) + 600);
          return;
        }
        bird.classList.remove("is-flying");
        place(to);
        // Landing on his photo gives it a little nudge.
        if (spot === "photo" && photoPaper && !still) gust(photoPaper, { dir: facing, strength: 0.25 });
        say(spot, text);
        if (calling) cta?.classList.add("is-calling");
        later(() => {
          hush();
          later(then ?? roam, 650);
        }, talkFor(text) + (calling ? 1200 : 0));
      };

      if (still || dist < 2) return land();

      if (Math.abs(to.x - from.x) > 4) facing = to.x > from.x ? 1 : -1;
      bird.classList.add("is-flying");
      // Crossing from one side of the photo to the other, he goes the long
      // way, right over it, so it flutters in his wake.
      const crossing =
        !inSection(spot) &&
        Math.abs(from.x) < 700 &&
        Math.abs(from.y) < 700 &&
        from.x * to.x < 0 &&
        Math.abs(to.x - from.x) > 200 &&
        spot !== "photo";
      const over = { x: PHOTO[0], y: PHOTO[1] - 40 };
      const ctrl = crossing
        ? { x: 2 * over.x - (from.x + to.x) / 2, y: 2 * over.y - (from.y + to.y) / 2 }
        : { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 50 - dist * 0.18 };
      const fanned = new Set<HTMLElement>();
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
        const dx = p.x - pos.x;
        place(p, Math.sin(k * Math.PI) * 10);
        // Passing over his photo, or a card, sets it swinging on its pin.
        fan(fanned, dx, crossing ? 1 : 0.55);
        if (k < 1) raf = requestAnimationFrame(step);
        else land();
      };
      raf = requestAnimationFrame(step);
    };
    visitRef.current = visit;

    // The sign-up note asks him to say something at each step.
    const onSay = (e: Event) => {
      const { spot, text } = (e as CustomEvent<{ spot: string; text: string }>).detail;
      if (!held) visit(spot, text);
    };
    window.addEventListener("pako-say", onSay);

    /*
     * The hint: Pako leaves the wall, flies along the nav over each paper
     * slip (each one flutters as he passes), and
     * comes back. He flies above the nav, so this is a copy of him in screen
     * space while the one on the wall hides.
     */
    const hint = () => {
      const hb = hintBird;
      const slips = [...document.querySelectorAll<HTMLElement>(".nav-slips li")];
      if (!hb || !slips.length || still || held) return;
      const g = ++gen;
      clear();
      hush();
      const W = window.innerWidth;
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const size = PAKO * z;
      const r = bird.getBoundingClientRect();
      const seen = r.right > 0 && r.left < W && r.bottom > 0 && r.top < window.innerHeight;
      const start = seen ? { x: r.left + r.width / 2, y: r.top + r.height * 0.775 } : { x: W + size, y: 50 };
      const rects = slips.map((li) => li.getBoundingClientRect());
      const rtl = start.x > W / 2;
      const order = rects.map((_, i) => i);
      if (rtl) order.reverse();
      const a = rects[order[0]];
      const b = rects[order[order.length - 1]];
      const pts: Point[] = [
        start,
        { x: rtl ? a.right + 26 : a.left - 26, y: a.top + a.height * 0.75 },
        ...order.map((i) => ({ x: rects[i].left + rects[i].width / 2, y: rects[i].top + rects[i].height * 0.6 })),
        { x: rtl ? b.left - 26 : b.right + 26, y: b.top + b.height * 0.75 },
        seen ? start : { x: rtl ? -size : W + size, y: 50 },
      ];
      const lens = pts.slice(1).reduce((t, p, i) => t + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
      const ms = clampTo(lens / 0.7, 1600, 3400);
      const fanned = new Set<number>();

      bird.style.visibility = "hidden";
      hb.style.width = `${size}px`;
      hb.style.height = `${size}px`;
      hb.classList.add("is-on");

      let prev = start;
      const t0 = performance.now();
      const step = (now: number) => {
        if (g !== gen) return;
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        const p = along(pts, e);
        const dx = p.x - prev.x;
        prev = p;
        if (Math.abs(dx) > 0.3) hb.style.setProperty("--facing", dx > 0 ? "1" : "-1");
        hb.style.transform = `translate(${p.x - size / 2}px, ${p.y - size * 0.775}px)`;
        rects.forEach((q, i) => {
          if (!fanned.has(i) && Math.abs(p.x - (q.left + q.width / 2)) < q.width / 2 && Math.abs(p.y - (q.top + q.height / 2)) < q.height) {
            fanned.add(i);
            gust(slips[i], { dir: dx >= 0 ? 1 : -1, strength: 0.85 });
          }
        });
        if (k < 1) {
          raf = requestAnimationFrame(step);
          return;
        }
        hb.classList.remove("is-on");
        bird.style.visibility = "";
        later(() => carryOn(), 1200);
      };
      raf = requestAnimationFrame(step);
    };
    hintRef.current = hint;

    // He waits on his photo until the intro is over, then walks you through.
    place(perchOf("photo"));
    let tourAt = -1;
    const tour = (n: number) => {
      const beat = TOUR[n];
      tourAt = beat ? n : -1;
      if (!beat) return visit(pickNext());
      visit(beat.spot, beat.text, () => tour(n + 1), beat.cta);
    };
    /** Back to what he was doing: the walk-through, or his rounds. */
    const carryOn = () => {
      if (hereRef.current !== "home") return;
      if (tourAt >= 0) tour(tourAt);
      else visit(pickNext());
    };

    /*
     * Off to another section with you: he flies over alongside the wall and
     * has a short word on each heading and card there, one after another.
     * Back home, he picks up his walk-through where he left it.
     */
    const follow = (id: Section) => {
      if (held) return;
      showedHome = false;
      if (id === "home") {
        if (tourAt >= 0) tour(tourAt);
        else visit("photo", "Home sweet home!");
        return;
      }
      // How it works on a phone shows one card at a time: after his sweep
      // and a word from the heading, he waits on the card in view.
      const car = CAROUSELS[id];
      if (narrow && car) {
        sweep(id, () => visit(car.label, undefined, () => toCard(cardRef.current)));
        return;
      }
      const spots = [...canvas.querySelectorAll<HTMLElement>(`#${id} [data-spot]`)].map((el) => el.dataset.spot ?? "");
      const step = (i: number) => {
        if (i < spots.length) visit(spots[i], undefined, () => step(i + 1));
        else roam();
      };
      sweep(id, () => step(0));
    };

    /*
     * Arriving at a section: he comes in beside its row of cards, then in one
     * smooth sweep, no zigzags, low across them (each one sways a little as
     * he passes) and curving on up to land on its heading.
     */
    const sweep = (id: Section, then: () => void) => {
      const g = ++gen;
      clear();
      hush();
      const cards = [...canvas.querySelectorAll<HTMLElement>(`#${id} .step-card, #${id} .region-card`)];
      const title = [...canvas.querySelectorAll<HTMLElement>(`#${id} [data-spot]`)][0]?.dataset.spot;
      if (still || !cards.length || !title) return then();
      const f = (frameRef.current ?? canvas).getBoundingClientRect();
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const cam = camRef.current;
      const toWall = (x: number, y: number): Point => ({
        x: cam.x + (x - (f.left + f.width / 2)) / z,
        y: cam.y + (y - (f.top + f.height / 2)) / z,
      });
      const rects = cards.map((el) => el.getBoundingClientRect());
      const a = toWall(Math.min(...rects.map((r) => r.left)), Math.min(...rects.map((r) => r.top)));
      const b = toWall(Math.max(...rects.map((r) => r.right)), Math.max(...rects.map((r) => r.bottom)));
      // Side by side: one level line through their upper part. Stacked (on a
      // phone): one straight line down through their middle.
      const across = b.x - a.x > (b.y - a.y) * 1.2;
      let start: Point;
      let end: Point;
      if (across) {
        const y = a.y + Math.min(90, (b.y - a.y) * 0.3);
        const fromLeft = pos.x < (a.x + b.x) / 2;
        start = { x: fromLeft ? a.x - 50 : b.x + 50, y };
        end = { x: fromLeft ? b.x + 30 : a.x - 30, y };
      } else {
        const x = (a.x + b.x) / 2;
        start = { x, y: a.y - 40 };
        end = { x, y: b.y - 30 };
      }

      /** One stretch of flight: `at(e)` is where he is, e from 0 to 1. */
      const fly = (at: (e: number) => Point, ms: number, ease: boolean, next: () => void) => {
        const fanned = new Set<HTMLElement>();
        bird.classList.add("is-flying");
        const t0 = performance.now();
        const step = (now: number) => {
          if (g !== gen) return;
          const k = Math.min(1, (now - t0) / ms);
          const e = ease ? (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2) : k;
          const p = at(e);
          const dx = p.x - pos.x;
          if (Math.abs(dx) > 0.5) facing = dx > 0 ? 1 : -1;
          place(p, ease ? Math.sin(k * Math.PI) * 10 : 4);
          fan(fanned, dx, 0.6);
          if (k < 1) raf = requestAnimationFrame(step);
          else next();
        };
        raf = requestAnimationFrame(step);
      };

      // In alongside the wall's glide, arriving level with the cards...
      const from = { ...pos };
      const dir = { x: end.x - start.x, y: end.y - start.y };
      const span = Math.hypot(dir.x, dir.y) || 1;
      const ctrl = { x: start.x - (dir.x / span) * 400, y: start.y - (dir.y / span) * 400 };
      const arc = (e: number) => ({
        x: (1 - e) ** 2 * from.x + 2 * (1 - e) * e * ctrl.x + e * e * start.x,
        y: (1 - e) ** 2 * from.y + 2 * (1 - e) * e * ctrl.y + e * e * start.y,
      });
      // ...then one curve: on across them, bending up to the heading.
      const top = perchOf(title);
      const c1 = end;
      const c2 = across ? { x: end.x, y: top.y - 40 } : { x: end.x + 160, y: (end.y + top.y) / 2 };
      const sweepTo = (e: number) => {
        const u = 1 - e;
        return {
          x: u ** 3 * start.x + 3 * u * u * e * c1.x + 3 * u * e * e * c2.x + e ** 3 * top.x,
          y: u ** 3 * start.y + 3 * u * u * e * c1.y + 3 * u * e * e * c2.y + e ** 3 * top.y,
        };
      };
      const length = span + Math.hypot(top.x - end.x, top.y - end.y);
      // One flight, no stop between the two: it eases out from where he was
      // and eases in to land.
      const inMs = GLIDE + 100;
      const acrossMs = Math.max(900, length / 0.7);
      const split = inMs / (inMs + acrossMs);
      const path = (e: number) => (e < split ? arc(e / split) : sweepTo((e - split) / (1 - split)));
      fly(path, inMs + acrossMs, true, () => {
        bird.classList.remove("is-flying");
        then();
      });
    };
    followRef.current = follow;

    /** On a phone: hop to the How it works card the visitor swiped to, and say its line. */
    const toCard = (i: number) => {
      const car = CAROUSELS[hereRef.current];
      if (held || !car) return;
      visit(`${car.spot}-${i}`);
    };
    toCardRef.current = toCard;

    /*
     * Poking and picking him up. A tap gets a line, politer the first few
     * times; a press that moves (or holds) picks him up, and he dangles from
     * your finger, wriggling and complaining, until you let go.
     */
    const frame = frameRef.current;
    let pokes = 0;
    let lastPoke = 0;
    let intro = 0;
    let held: { id: number; x: number; y: number; sx: number; sy: number; dragging: boolean } | null = null;
    let holdTimer = 0;
    let holdFrame = 0;
    let moan = 0;

    /** A point on the screen as a point on the wall. */
    const toWall = (cx: number, cy: number): Point => {
      const r = (frame ?? canvas).getBoundingClientRect();
      const z = narrow ? ZOOM_NARROW : ZOOM_WIDE;
      const cam = camRef.current;
      return { x: cam.x + (cx - (r.left + r.width / 2)) / z, y: cam.y + (cy - (r.top + r.height / 2)) / z };
    };

    const ruffle = () =>
      bird.querySelector(".hero-pako-body")?.animate(
        [
          { translate: "0 0" },
          { translate: "-2px -1px" },
          { translate: "2px 0" },
          { translate: "-1px 1px" },
          { translate: "0 0" },
        ],
        { duration: 380, easing: "ease-in-out" },
      );

    const poke = () => {
      gen++;
      clear();
      hush();
      bird.classList.remove("is-flying");
      place(pos);
      const now = performance.now();
      pokes = now - lastPoke < 9000 ? pokes + 1 : 0;
      lastPoke = now;
      const text =
        pokes < 2 ? INTRODUCTIONS[intro++ % INTRODUCTIONS.length] : pokes < 6 ? pick(ANNOYED) : pick(FURIOUS);
      ruffle();
      say("", text);
      // Had enough: off he goes sooner.
      const fed = pokes >= 8;
      if (fed) pokes = 0;
      later(() => {
        hush();
        later(carryOn, 500);
      }, fed ? 1800 : talkFor(text));
    };

    const grab = () => {
      const h = held;
      if (!h || h.dragging) return;
      h.dragging = true;
      gen++;
      clear();
      hush();
      bird.classList.add("is-held", "is-flying");
      say("", pick(GRABBED));
      clearInterval(moan);
      moan = window.setInterval(() => say("", pick(STRUGGLE)), 2100);
      const loop = () => {
        const hold = held;
        if (!hold?.dragging) return;
        const t = performance.now();
        // Dangling by his back from your finger, wriggling.
        const at = toWall(hold.x, hold.y);
        place(
          { x: at.x + Math.sin(t / 37) * 2.4 + Math.sin(t / 13) * 0.8, y: at.y + PAKO * 0.45 + Math.cos(t / 29) * 1.8 },
          Math.sin(t / 55) * 16,
        );
        if (bubble.classList.contains("is-on")) pinBubble();
        holdFrame = requestAnimationFrame(loop);
      };
      cancelAnimationFrame(holdFrame);
      holdFrame = requestAnimationFrame(loop);
    };

    const letGo = () => {
      cancelAnimationFrame(holdFrame);
      clearInterval(moan);
      bird.classList.remove("is-held");
      ruffle();
      // Let go in mid-air, he can't just stand there: he hovers, wings
      // going, while he has his say, then flies off to something to perch on.
      const g = ++gen;
      const at = { ...pos };
      const t0 = performance.now();
      bird.classList.add("is-flying");
      const bob = (now: number) => {
        if (g !== gen) return;
        const w = Math.sin((now - t0) / 260);
        place({ x: at.x, y: at.y - w * 3 }, w * 4);
        if (bubble.classList.contains("is-on")) pinBubble();
        raf = requestAnimationFrame(bob);
      };
      raf = requestAnimationFrame(bob);
      say("", pick(RELEASED));
      later(() => {
        hush();
        later(perchNear, 300);
      }, 1700);
    };

    /** Off to the nearest thing to stand on: on home, his rounds; in a section, its nearest card or heading. */
    const perchNear = () => {
      const here = hereRef.current;
      if (here === "home") return carryOn();
      const spots = [...canvas.querySelectorAll<HTMLElement>(`#${here} [data-spot]`)].map((el) => el.dataset.spot ?? "");
      const near = spots
        .map((s) => ({ s, d: Math.hypot(perchOf(s).x - pos.x, perchOf(s).y - pos.y) }))
        .sort((a, b) => a.d - b.d)[0];
      if (near) visit(near.s);
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || held) return;
      e.preventDefault();
      e.stopPropagation();
      bird.setPointerCapture(e.pointerId);
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, dragging: false };
      clearTimeout(holdTimer);
      holdTimer = window.setTimeout(grab, 280);
    };
    const onMove = (e: PointerEvent) => {
      const h = held;
      if (!h || e.pointerId !== h.id) return;
      e.stopPropagation();
      h.x = e.clientX;
      h.y = e.clientY;
      if (!h.dragging && Math.hypot(h.x - h.sx, h.y - h.sy) > 6) grab();
    };
    const onUp = (e: PointerEvent) => {
      const h = held;
      if (!h || e.pointerId !== h.id) return;
      e.stopPropagation();
      clearTimeout(holdTimer);
      held = null;
      if (bird.hasPointerCapture(e.pointerId)) bird.releasePointerCapture(e.pointerId);
      if (h.dragging) letGo();
      else if (e.type === "pointerup") poke();
    };
    bird.addEventListener("pointerdown", onDown);
    bird.addEventListener("pointermove", onMove);
    bird.addEventListener("pointerup", onUp);
    bird.addEventListener("pointercancel", onUp);

    // Opened straight onto a section: he starts there.
    const begin = () =>
      later(() => {
        if (hereRef.current === "home") tour(0);
        else {
          tourAt = 0;
          follow(hereRef.current);
        }
      }, 500);
    if (document.documentElement.dataset.revealed !== undefined) begin();
    else {
      window.addEventListener("pinnly:revealed", begin, { once: true });
      later(begin, 6000);
    }

    return () => {
      gen++;
      clear();
      cancelAnimationFrame(nudge);
      window.removeEventListener("pinnly:revealed", begin);
      bird.classList.remove("is-flying");
      bird.style.visibility = "";
      clearTimeout(holdTimer);
      cancelAnimationFrame(holdFrame);
      clearInterval(moan);
      bird.classList.remove("is-held");
      bird.removeEventListener("pointerdown", onDown);
      bird.removeEventListener("pointermove", onMove);
      bird.removeEventListener("pointerup", onUp);
      bird.removeEventListener("pointercancel", onUp);
      hintBird?.classList.remove("is-on");
      window.removeEventListener("pako-say", onSay);
    };
  }, [narrow]);

  // A section that changes size (the sign-up note, step to step): ease the
  // view to fit it again. Given an element (detail.show), ease just far
  // enough that all of it is on screen instead.
  useEffect(() => {
    let raf = 0;
    const refit = (e: Event) => {
      cancelAnimationFrame(raf);
      if (glideRef.current || dragRef.current) return;
      const from = { ...camRef.current };
      let to = spotRef.current(hereRef.current);
      const show = (e as CustomEvent<{ show?: Element } | null>).detail?.show;
      if (show) {
        const r = show.getBoundingClientRect();
        const below = r.bottom - (window.innerHeight - 16);
        if (below <= 0) return;
        // Its size on screen over its own size is the wall's zoom.
        const z = show instanceof HTMLElement && show.offsetHeight ? r.height / show.offsetHeight : 1;
        to = { x: from.x, y: from.y + below / z };
      }
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 450);
        const e = 1 - (1 - k) ** 3;
        aimRef.current({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    window.addEventListener("wall-refit", refit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("wall-refit", refit);
    };
  }, []);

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
    // A section's Back button: home, as if the logo were clicked.
    const back = () => goRef.current("home");
    window.addEventListener("hashchange", follow);
    window.addEventListener(WALL_HOME, back);
    return () => {
      window.removeEventListener("hashchange", follow);
      window.removeEventListener(WALL_HOME, back);
    };
  }, []);

  // The photo hangs from its pin and the nav slips from their tape: both
  // swing in the air Pako makes.
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>(".wall-photo-paper, .nav-slips li")];
    const offs = els.map((el) => sway(el, el.tagName === "LI" ? 14 : 7));
    // Section cards are already tilted (and pinned up with an animation),
    // so they sway on their pins without touching their own transform. Just
    // a breath of air as Pako passes: no swinging back and forth.
    for (const el of document.querySelectorAll<HTMLElement>(".step-card, .region-card")) {
      offs.push(sway(el, 4, el.classList.contains("step-card") ? 15 : 16, true));
    }
    return () => offs.forEach((off) => off());
  }, []);

  /** How far the camera may wander in this section: until the edge of what's
      pinned there (plus a margin) meets the edge of the screen. */
  const rangeOf = (): Range => {
    const v = viewOf(hereRef.current);
    const canvas = canvasRef.current;
    if (!canvas) return { x0: v.x, x1: v.x, y0: v.y, y1: v.y };
    const cam = camRef.current;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const here = hereRef.current;
    const els =
      here === "home"
        ? [...canvas.querySelectorAll(":scope > [data-spot], :scope > .wall-title, :scope > .wall-cta")]
        : [document.getElementById(here)];
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const el of els) {
      if (!el) continue;
      const q = el.getBoundingClientRect();
      x0 = Math.min(x0, cam.x + (q.left - W / 2) / zoom);
      x1 = Math.max(x1, cam.x + (q.right - W / 2) / zoom);
      y0 = Math.min(y0, cam.y + (q.top - H / 2) / zoom);
      y1 = Math.max(y1, cam.y + (q.bottom - H / 2) / zoom);
    }
    const m = 40;
    return {
      x0: Math.min(x0 - m + W / 2 / zoom, v.x),
      x1: Math.max(x1 + m - W / 2 / zoom, v.x),
      y0: Math.min(y0 - m + (H / 2 - 84) / zoom, v.y),
      y1: Math.max(y1 + m - H / 2 / zoom, v.y),
    };
  };

  /**
   * On a phone: spring over to one of a carousel section's cards. The spring is
   * a little loose, so the wall overshoots and settles back: each card is a
   * stop. `v` is the speed the swipe let go at.
   */
  const snapCard = (i: number, v = 0) => {
    const id = hereRef.current;
    const xs = cardsX(id);
    if (!xs.length) return;
    const n = clampTo(i, 0, xs.length - 1);
    // A new card in view: it stops flapping, and Pako follows to it.
    if (n !== cardRef.current) toCardRef.current(n);
    stillFlaps(id, document.querySelectorAll(`#${id} ${CAROUSELS[id]?.cards}`)[n]);
    cardRef.current = n;
    cancelAnimationFrame(settleRef.current);
    const tx = xs[n];
    const ty = viewOf(id).y;
    let { x, y } = camRef.current;
    let vx = clampTo(v, -2400, 2400);
    let vy = 0;
    let last = performance.now();
    const step = (now: number) => {
      if (dragRef.current || glideRef.current) return;
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      vx += (-170 * (x - tx) - 13 * vx) * dt;
      vy += (-170 * (y - ty) - 26 * vy) * dt;
      x += vx * dt;
      y += vy * dt;
      if (Math.abs(x - tx) < 0.3 && Math.abs(vx) < 4 && Math.abs(y - ty) < 0.3) {
        aim({ x: tx, y: ty });
        return;
      }
      aim({ x, y });
      settleRef.current = requestAnimationFrame(step);
    };
    settleRef.current = requestAnimationFrame(step);
  };

  /*
   * On a phone only one card shows at a time, so every few seconds the next
   * one flaps from the bottom, its lower edge reaching in from the right:
   * there's more to swipe to. Added on top of its own tilt and sway.
   */
  useEffect(() => {
    if (!narrow || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let turn = 0;
    const timer = window.setInterval(() => {
      const here = hereRef.current;
      const car = CAROUSELS[here];
      if (!car || glideRef.current || dragRef.current) return;
      if (performance.now() - touchedRef.current < 2500) return;
      const cards = document.querySelectorAll<HTMLElement>(`#${here} ${car.cards}`);
      const at = cardRef.current;
      // A card beside the one in view flaps toward it; the one in view stays
      // still. With a card on each side, they take turns.
      const beside = [
        [cards[at + 1], -1],
        [cards[at - 1], 1],
      ].filter(([el]) => el) as [HTMLElement, number][];
      if (!beside.length) return;
      const [el, side] = beside[turn++ % beside.length];
      flap(el, side);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [narrow]);

  /** Another finger joined or left: carry on from where the wall is now. */
  const rebase = (d: Drag) => {
    const m = middleOf(d.pts);
    d.sx = m.x;
    d.sy = m.y;
    d.cam = { ...camRef.current };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Only the main button drags: a right-click's menu can swallow its pointerup.
    if (e.pointerType === "mouse" && e.button !== 0) return;
    touchedRef.current = performance.now();
    stillFlaps(hereRef.current);
    if (glideRef.current) return;
    if ((e.target as HTMLElement).closest(".hero-pako")) return;
    // The sign-up note is for writing on, not for dragging the wall.
    if ((e.target as HTMLElement).closest(".join-card")) return;
    // There's only one mouse: a drag still open when it's pressed again lost its pointerup.
    if (e.pointerType === "mouse") dragRef.current = null;
    const d = dragRef.current;
    if (d) {
      d.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      rebase(d);
      return;
    }
    cancelAnimationFrame(settleRef.current);
    const here = hereRef.current;
    const carousel = narrow && !!CAROUSELS[here];
    let range = rangeOf();
    if (carousel) {
      const xs = cardsX(here);
      const y = viewOf(here).y;
      if (xs.length) range = { x0: xs[0], x1: xs[xs.length - 1], y0: y, y1: y };
    }
    dragRef.current = {
      pts: new Map([[e.pointerId, { x: e.clientX, y: e.clientY }]]),
      sx: e.clientX,
      sy: e.clientY,
      cam: { ...camRef.current },
      range,
      moved: false,
      carousel,
      vx: 0,
      lx: camRef.current.x,
      lt: performance.now(),
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.pts.has(e.pointerId)) return;
    d.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = middleOf(d.pts);
    const dx = m.x - d.sx;
    const dy = m.y - d.sy;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      d.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the drag still works without it.
      }
    }
    const raw = { x: d.cam.x - dx / zoom, y: d.cam.y - dy / zoom };
    const { x0, x1, y0, y1 } = d.range;
    const x = rubber(raw.x, x0, x1);
    aim({ x, y: d.carousel ? y0 : rubber(raw.y, y0, y1) });
    const now = performance.now();
    if (now > d.lt) {
      d.vx = d.vx * 0.4 + ((x - d.lx) / ((now - d.lt) / 1000)) * 0.6;
      d.lx = x;
      d.lt = now;
    }
    // Pushing hard against the border: Pako shows the way to the rest.
    const over = (d.carousel
      ? Math.max(x0 - raw.x, raw.x - x1)
      : Math.max(x0 - raw.x, raw.x - x1, y0 - raw.y, raw.y - y1)) * zoom;
    if (over > 60 && now - hintAtRef.current > 7000) {
      hintAtRef.current = now;
      hintRef.current();
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !d.pts.has(e.pointerId)) return;
    d.pts.delete(e.pointerId);
    // Other fingers still down: the pan goes on with them.
    if (d.pts.size) return rebase(d);
    dragRef.current = null;
    if (!d.moved) return;
    draggedRef.current = true;
    // A carousel on a phone: on to the next card or back to the last one,
    // by how far and how fast the swipe went; one card at a time.
    if (d.carousel) {
      const xs = cardsRef.current[hereRef.current] ?? [];
      const at = cardRef.current;
      const shift = camRef.current.x - (xs[at] ?? camRef.current.x);
      const fling = performance.now() - d.lt < 120 ? d.vx : 0;
      let to = at;
      if (shift > 60 || fling > 350) to = at + 1;
      else if (shift < -60 || fling < -350) to = at - 1;
      return snapCard(to, fling);
    }
    // Settle back inside the border; on a phone's home wall, all the way
    // back to the middle once the last finger lets go.
    const from = { ...camRef.current };
    const home = narrow && hereRef.current === "home";
    const to = home
      ? HOME_NARROW
      : { x: clampTo(from.x, d.range.x0, d.range.x1), y: clampTo(from.y, d.range.y0, d.range.y1) };
    if (from.x === to.x && from.y === to.y) return;
    const ms = home ? 620 : 380;
    const t0 = performance.now();
    const step = (now: number) => {
      if (dragRef.current) return;
      const k = Math.min(1, (now - t0) / ms);
      const ease = 1 - (1 - k) ** 3;
      aim({ x: from.x + (to.x - from.x) * ease, y: from.y + (to.y - from.y) * ease });
      if (k < 1) settleRef.current = requestAnimationFrame(step);
    };
    settleRef.current = requestAnimationFrame(step);
  };

  // Kept current for the wheel handler below.
  const rangeRef = useRef(rangeOf);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    rangeRef.current = rangeOf;
    zoomRef.current = zoom;
  });

  /*
   * The mouse wheel and two-finger trackpad scrolling pan the wall too,
   * within the same border. The camera eases toward where the wheel points,
   * so a notchy mouse wheel still moves smoothly. Scrolling on against the
   * border for a moment sends Pako over the nav, as dragging past it does.
   */
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let target: Point | null = null;
    let range: Range | null = null;
    let raf = 0;
    let push = 0;
    let pushAt = 0;

    const ease = () => {
      if (!target || dragRef.current || glideRef.current) {
        target = null;
        raf = 0;
        return;
      }
      const cam = camRef.current;
      const next = { x: cam.x + (target.x - cam.x) * 0.28, y: cam.y + (target.y - cam.y) * 0.28 };
      if (Math.abs(target.x - next.x) < 0.3 && Math.abs(target.y - next.y) < 0.3) {
        aimRef.current(target);
        target = null;
        raf = 0;
        return;
      }
      aimRef.current(next);
      raf = requestAnimationFrame(ease);
    };

    const onWheel = (e: WheelEvent) => {
      // Pinch-zoom on a trackpad comes as a wheel with Ctrl held: leave it.
      if (e.ctrlKey) return;
      // Something on the wall that scrolls by itself (the terms) keeps the wheel.
      if ((e.target as HTMLElement).closest(".join-scroll, .join-crop")) return;
      e.preventDefault();
      if (dragRef.current || glideRef.current) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      let dx = e.deltaX * unit;
      let dy = e.deltaY * unit;
      // Shift + wheel scrolls sideways, as on any page.
      if (e.shiftKey && !dx) {
        dx = dy;
        dy = 0;
      }
      const z = zoomRef.current;
      // A fresh burst of scrolling: start from where the camera is.
      if (!raf || !target || !range) {
        target = { ...camRef.current };
        range = rangeRef.current();
      }
      const raw = { x: target.x + dx / z, y: target.y + dy / z };
      target = { x: clampTo(raw.x, range.x0, range.x1), y: clampTo(raw.y, range.y0, range.y1) };
      if (!raf) raf = requestAnimationFrame(ease);

      // Still scrolling on against the border: hint at the other sections.
      const over = Math.hypot(raw.x - target.x, raw.y - target.y) * z;
      const now = performance.now();
      if (over > 0) {
        push = now - pushAt < 350 ? push + over : over;
        pushAt = now;
        if (push > 320 && now - hintAtRef.current > 7000) {
          hintAtRef.current = now;
          push = 0;
          hintRef.current();
        }
      }
    };

    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      frame.removeEventListener("wheel", onWheel);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Click a note (or the photo) and Pako flies straight over to it.
  const onClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest(".join-card")) return;
    const spot = (e.target as HTMLElement).closest<HTMLElement>("[data-spot]")?.dataset.spot;
    if (spot) visitRef.current(spot);
  };

  // --zoom lets wall pieces size themselves to the screen in wall px.
  const frameStyle = { backgroundSize: `${grid}px ${grid}px`, "--zoom": zoom } as CSSProperties;
  const regionAt = (id: Section, width: number) => {
    const p = spotOf(id);
    return { left: p.x, top: p.y, width } as CSSProperties;
  };

  return (
    <section className="wall-shell" aria-labelledby="hero-title">
      <div
        className="wall-frame"
        ref={frameRef}
        style={frameStyle}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        role="region"
        aria-label="A sample wall"
      >
        <div ref={canvasRef} className="wall-canvas">
          <figure
            data-spot="photo"
            className="wall-photo"
            style={{ left: PHOTO[0], top: PHOTO[1], "--tilt": `${PHOTO_TILT}deg` } as CSSProperties}
          >
            <div className="wall-photo-paper">
              <PakoProfile className="block size-[160px]" />
              {/* His wall's address: everyone gets their own @handle. */}
              <figcaption className="wall-handle font-display text-lg font-bold tracking-tight">
                <span>@</span>pako
              </figcaption>
            </div>
          </figure>

          {/* The one way in: signs you up, or in if you already have a wall. */}
          <button
            type="button"
            className="wall-cta"
            style={{ top: narrow ? 196 : 176 }}
            onClick={() => go("join")}
          >
            Get started
          </button>

          <h1
            id="hero-title"
            tabIndex={-1}
            className="wall-title font-display font-bold tracking-tight"
            style={{ top: 104 }}
          >
            <span className="wall-title-line">Your Personal Wall</span>{" "}
            <span className="wall-title-line">for Everyone&apos;s Words</span>
          </h1>

          {NOTES.map((n, i) => {
            const [x, y] = narrow ? narrowSpot(n.wide) : n.wide;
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

          <section id="how-it-works" className="wall-region" style={regionAt("how-it-works", 1000)} aria-labelledby="how-title">
            <HowItWorks />
          </section>
          <section id="pricing" className="wall-region" style={regionAt("pricing", narrow ? 1000 : 1120)} aria-labelledby="pricing-title">
            <PricingRegion />
          </section>
          <section id="about" className="wall-region" style={regionAt("about", 1000)} aria-labelledby="about-title">
            <AboutRegion />
          </section>
          <section id="join" className="wall-region" style={regionAt("join", narrow ? 340 : 420)} aria-labelledby="join-title">
            <JoinRegion />
          </section>

          <div ref={birdRef} className="hero-pako" aria-hidden>
            <div className="hero-pako-body">
              <PakoWings />
              <Pako className="relative size-full text-ink" />
            </div>
          </div>
        </div>
      </div>

      {/* Pako when he leaves the wall to fly over the nav. */}
      <div ref={hintBirdRef} className="hint-pako is-flying" aria-hidden>
        <div className="hero-pako-body">
          <PakoWings />
          <Pako className="relative size-full text-ink" />
        </div>
      </div>
      {/* What Pako says: above everything, so it never covers a note. */}
      <div ref={bubbleRef} className="pako-bubble" aria-hidden />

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
                href={`#${item.id}`}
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
