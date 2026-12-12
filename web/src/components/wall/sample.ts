/*
 * Sample people, walls and notes for designing the signed-in pages, until
 * accounts and the API are in. Nothing here is real: names are made up.
 */

import type { NoteColor } from "../heroNotes";

export type Side = "top" | "right" | "bottom" | "left";
export type Plan = "free" | "plus";

/** A free wall is one square this size, in wall px; each Wall+ extension adds another beside it. */
export const WALL = 1200;
/** How far past the border a visitor may still pin a note: it waits there until the owner extends that way. */
export const OUTSIDE = 320;
/** Free walls may delete this many notes; Wall+ has no limit. */
export const FREE_DELETES = 5;
export const FREE_NOTES = 30;

export const REACTIONS = ["❤️", "🥹", "😂", "👏", "🫶"] as const;

export type Person = {
  name: string;
  username: string;
  /** A colour behind their initial, until photos load. */
  tint: string;
};

export type WallNote = {
  id: string;
  message: string;
  /** Who pinned it, or null when anonymous. */
  from: string | null;
  /** The name they signed it with instead of their account's: shown, but not linked to it. */
  name?: string;
  /** An anonymous sender's clue (Wall+ owners see it). */
  hint?: string;
  color: NoteColor;
  /** Its centre on the wall, (0, 0) being the photo's middle, in wall px. */
  x: number;
  y: number;
  tilt: number;
  /** The wall owner's reaction (Wall+). */
  reaction?: string;
  /** Pinned by you, the signed-in visitor. */
  mine?: boolean;
  /** Days ago. */
  ago: number;
};

export type Friendship = "friends" | "none" | "sent" | "incoming";

export type OwnedWall = Person & {
  bio: string;
  plan: Plan;
  /** Wall+ squares bought, each beside the last on that side. */
  extensions: Side[];
  /** Friends only: only friends see the wall, and only friends pin. */
  private: boolean;
  /** Closed: anyone who may see it can still look, but no one can pin. */
  closed: boolean;
  friendship: Friendship;
  notes: WallNote[];
  /** How many days ago the wall was made. */
  since: number;
};

export const PEOPLE: Person[] = [
  { name: "Andrea Santos", username: "andeng", tint: "#e2bb72" },
  { name: "Jepoy Ramirez", username: "jepoy", tint: "#9fc3a8" },
  { name: "Mika Villanueva", username: "mikav", tint: "#e7a58b" },
  { name: "Carlo Mendoza", username: "carlo.m", tint: "#a9b8d6" },
  { name: "Bea Flores", username: "beaflores", tint: "#d9b1d0" },
  { name: "Paolo Reyes", username: "pao_reyes", tint: "#c9c17d" },
  { name: "Trisha Lim", username: "trish", tint: "#8fc7c4" },
  { name: "Kenneth Uy", username: "kenuy", tint: "#d6a26c" },
];

export const who = (username: string) => PEOPLE.find((p) => p.username === username);

export const FRIENDS: Person[] = ["andeng", "jepoy", "mikav", "trish"].map((u) => who(u) as Person);
/** Asked to be your friend: yours to accept. */
export const REQUESTS_IN: Person[] = ["carlo.m", "pao_reyes"].map((u) => who(u) as Person);
/** You asked; waiting on them. */
export const REQUESTS_OUT: Person[] = ["kenuy"].map((u) => who(u) as Person);

/** Notes friends pinned on your own wall. */
export const MY_NOTES: WallNote[] = [
  { id: "n1", message: "Best groupmate ever. You carry the team and still make everyone laugh.", from: "jepoy", color: "paper", x: -420, y: -40, tilt: -3, ago: 2 },
  { id: "n2", message: "You always know what to say when I'm down. Thank you for being you.", from: "andeng", color: "butter", x: 430, y: 10, tilt: 2.5, reaction: "🫶", ago: 1 },
  { id: "n3", message: "I never said it out loud, but you're the reason I didn't quit.", from: null, hint: "we sat together in Math 11", color: "kraft", x: -60, y: -450, tilt: 1.5, ago: 4 },
  { id: "n4", message: "Your laugh fixes bad days. Don't ever change.", from: "mikav", color: "ink", x: 30, y: 440, tilt: -2, ago: 6 },
  { id: "n5", message: "Thank you for the notes you lent me before finals. Lifesaver!", from: null, color: "paper", x: 400, y: -380, tilt: -1.5, ago: 9 },
];

/**
 * Pinned past your border, where the person put them: you see them there,
 * blurred, and read them once you extend that way.
 */
export const MY_WAITING: (WallNote & { side: Side })[] = [
  { id: "w1", side: "right", message: "You were the first person who talked to me on day one.", from: "pao_reyes", color: "butter", x: 735, y: -170, tilt: 2, ago: 1 },
  { id: "w2", side: "right", message: "Thank you for covering for me at work. I owe you!", from: null, color: "kraft", x: 780, y: 250, tilt: -2.5, ago: 3 },
  { id: "w3", side: "bottom", message: "Proud of you, always.", from: "trish", color: "paper", x: -300, y: 745, tilt: 1.5, ago: 5 },
];

export type PinnedByMe = {
  id: string;
  /** Whose wall it's on. */
  wall: string;
  message: string;
  anonymous: boolean;
  color: NoteColor;
  ago: number;
  /** Outside their border, waiting for them to extend. */
  waiting?: boolean;
};

/** Notes you pinned on other people's walls. */
export const PINNED_BY_ME: PinnedByMe[] = [
  { id: "a3", wall: "andeng", message: "Happy birthday! Thanks for always saving me a seat.", anonymous: false, color: "butter", ago: 1 },
  { id: "j4", wall: "jepoy", message: "You make every group project feel easy. Salamat!", anonymous: false, color: "paper", ago: 3, waiting: true },
  { id: "t2", wall: "trish", message: "I admire how brave you are. You inspire me more than you know.", anonymous: true, color: "kraft", ago: 6 },
  { id: "m2", wall: "mikav", message: "Kape again soon? I miss our long talks.", anonymous: false, color: "ink", ago: 12 },
];

const notes = (prefix: string, list: Omit<WallNote, "id">[]): WallNote[] => list.map((n, i) => ({ ...n, id: `${prefix}${i + 1}` }));

/** Other people's walls, as a visitor sees them. */
export const WALLS: Record<string, OwnedWall> = {
  andeng: {
    ...(who("andeng") as Person),
    bio: "Coffee, sketchbooks, and too many tabs open. Pin me something nice!",
    plan: "plus",
    extensions: ["right"],
    private: false,
    closed: false,
    since: 142,
    friendship: "friends",
    notes: notes("a", [
      { message: "You light up every room you walk into. Never forget that.", from: "mikav", color: "butter", x: -420, y: -60, tilt: -2.5, reaction: "❤️", ago: 2 },
      { message: "Thank you for staying up with me the night before my defense.", from: "trish", color: "paper", x: 400, y: -380, tilt: 2, ago: 5 },
      { message: "Happy birthday! Thanks for always saving me a seat.", from: "juan", color: "butter", x: 980, y: 120, tilt: -1.5, mine: true, ago: 1 },
      { message: "Your drawings deserve a gallery. I mean it.", from: null, hint: "your seatmate in Art Appreciation", color: "kraft", x: 1500, y: -300, tilt: 1.5, reaction: "🥹", ago: 3 },
      { message: "Still the funniest person in our group chat.", from: "jepoy", color: "ink", x: 20, y: 450, tilt: 2, ago: 8 },
    ]),
  },
  jepoy: {
    ...(who("jepoy") as Person),
    bio: "Engineering student. Will fix your laptop for food.",
    plan: "free",
    extensions: [],
    private: false,
    closed: false,
    since: 96,
    friendship: "friends",
    notes: notes("j", [
      { message: "Bro, you're the most patient person I know.", from: "kenuy", name: "Ken from the band", color: "paper", x: -400, y: -120, tilt: -2, ago: 3 },
      { message: "Thanks for walking me home that rainy night.", from: null, color: "butter", x: 380, y: 300, tilt: 2.5, ago: 6 },
      { message: "Ikaw ang pinaka-chill sa barkada. Never change.", from: "mikav", color: "kraft", x: 60, y: -440, tilt: 1, ago: 10 },
      { message: "You make every group project feel easy. Salamat!", from: "juan", color: "paper", x: 790, y: -80, tilt: -1.5, mine: true, ago: 3 },
      { message: "Someone finally said it: you're a great listener.", from: "trish", color: "ink", x: -120, y: 760, tilt: 2, ago: 4 },
    ]),
  },
  mikav: {
    ...(who("mikav") as Person),
    bio: "",
    plan: "free",
    extensions: [],
    private: false,
    closed: false,
    since: 61,
    friendship: "friends",
    notes: notes("m", [
      { message: "Your playlist got me through finals week.", from: "andeng", color: "butter", x: 420, y: -80, tilt: 2, ago: 2 },
      { message: "Kape again soon? I miss our long talks.", from: "juan", color: "ink", x: -410, y: 160, tilt: -2, mine: true, ago: 12 },
    ]),
  },
  trish: {
    ...(who("trish") as Person),
    bio: "Nursing. Plants. Long walks and longer talks.",
    plan: "plus",
    extensions: [],
    private: true,
    closed: false,
    since: 210,
    friendship: "friends",
    notes: notes("t", [
      { message: "Thank you for taking care of all of us, always.", from: "andeng", color: "paper", x: -380, y: -300, tilt: -2, ago: 1 },
      { message: "I admire how brave you are. You inspire me more than you know.", from: null, color: "kraft", x: 420, y: 120, tilt: 2, mine: true, ago: 6 },
    ]),
  },
  "carlo.m": {
    ...(who("carlo.m") as Person),
    bio: "Graduating! Leave a note before I go.",
    plan: "free",
    extensions: [],
    private: false,
    closed: true,
    since: 33,
    friendship: "incoming",
    notes: notes("c", [
      { message: "Congrats, Carlo! So proud of you.", from: "pao_reyes", color: "butter", x: -380, y: 20, tilt: -2, ago: 4 },
      { message: "Best org president we ever had.", from: null, color: "paper", x: 400, y: -260, tilt: 1.5, ago: 9 },
    ]),
  },
  beaflores: {
    ...(who("beaflores") as Person),
    bio: "",
    plan: "free",
    extensions: [],
    private: true,
    closed: false,
    since: 18,
    friendship: "none",
    notes: [],
  },
  pao_reyes: {
    ...(who("pao_reyes") as Person),
    bio: "Photographer. Mostly of food.",
    plan: "free",
    extensions: [],
    private: false,
    closed: false,
    since: 75,
    friendship: "incoming",
    notes: [],
  },
  kenuy: {
    ...(who("kenuy") as Person),
    bio: "",
    plan: "free",
    extensions: [],
    private: false,
    closed: false,
    since: 9,
    friendship: "sent",
    notes: notes("k", [{ message: "Thanks for the ride to the airport!", from: "jepoy", color: "paper", x: 380, y: -40, tilt: 2, ago: 2 }]),
  },
};

/** The squares of a wall, in grid steps from the first: each extension sits past the last one on its side. */
export const squares = (extensions: Side[]): { gx: number; gy: number }[] => {
  const out = [{ gx: 0, gy: 0 }];
  const far: Record<Side, number> = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const side of extensions) {
    far[side]++;
    const n = far[side];
    out.push(side === "right" ? { gx: n, gy: 0 } : side === "left" ? { gx: -n, gy: 0 } : side === "top" ? { gx: 0, gy: -n } : { gx: 0, gy: n });
  }
  return out;
};

/** Whether a point sits inside the wall's squares. */
export const insideWall = (extensions: Side[], x: number, y: number) =>
  squares(extensions).some(({ gx, gy }) => Math.abs(x - gx * WALL) <= WALL / 2 && Math.abs(y - gy * WALL) <= WALL / 2);

/** The wall's outer box, in wall px. */
export const wallBox = (extensions: Side[]) => {
  const sq = squares(extensions);
  return {
    left: Math.min(...sq.map((s) => s.gx)) * WALL - WALL / 2,
    right: Math.max(...sq.map((s) => s.gx)) * WALL + WALL / 2,
    top: Math.min(...sq.map((s) => s.gy)) * WALL - WALL / 2,
    bottom: Math.max(...sq.map((s) => s.gy)) * WALL + WALL / 2,
  };
};

/** "Today" for the sample notes, fixed so the server and the browser agree. */
const SAMPLE_TODAY = Date.UTC(2026, 11, 12);
/** When a note was pinned, numbers only: 12/10/26. */
export const pinnedOn = (days: number) => {
  const d = new Date(SAMPLE_TODAY - days * 86_400_000);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())}/${two(d.getUTCFullYear() % 100)}`;
};
export const agoText = (days: number) => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);
