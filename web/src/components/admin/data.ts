/*
 * Everything the admin side shows, as sample data, until the API is in.
 * Each record has the fields the backend will keep (who, what, where, when,
 * status), so the screens can switch to real data without changing shape.
 * Names are made up. Times are relative to now: hours or days ago.
 */

import type { Feedback } from "../wall/Feedback";
import { isRecord, local, readJSON } from "../storage";

export const PRICES = { extension: 49, reveal: 99 } as const;

/* ---------------------------------------------------------------- Users */

export type UserStatus = "active" | "warned" | "suspended" | "banned";

export type AdminUser = {
  username: string;
  name: string;
  email: string;
  /** Colour behind their initial. */
  tint: string;
  /** Days since they joined. */
  joined: number;
  /** Hours since they were last on. */
  lastSeen: number;
  /** Wall+ extensions bought (or earned). */
  extensions: number;
  revealsBought: number;
  notesOnWall: number;
  /** Notes they pinned on other walls. */
  notesPinned: number;
  friends: number;
  visits: number;
  /** Reports made against notes they pinned. */
  reportsAgainst: number;
  /** Reports they sent. */
  reportsMade: number;
  status: UserStatus;
  /** A blue tick: a public figure or brand checked by the team. */
  verified: boolean;
  private: boolean;
  closed: boolean;
  signup: "email" | "google";
  invitedBy?: string;
  /** Total paid, in pesos. */
  spent: number;
  city: string;
};

const FIRST = ["Andrea", "Jepoy", "Mika", "Trish", "Carlo", "Paolo", "Bea", "Migs", "Kat", "Jaz", "Rico", "Lia", "Enzo", "Gab", "Yna", "Dani", "Sam", "Toni", "Ella", "Nico", "Pia", "Josh", "Rae", "Luis", "Mae", "Kyle", "Ica", "Ben", "Cha", "Vince", "Aly", "Drei", "Sofia", "Marco", "Rina", "Jules", "Tala", "Kiko", "Hans", "Lexi"];
const LAST = ["Santos", "Reyes", "Cruz", "Bautista", "Garcia", "Mendoza", "Torres", "Flores", "Villanueva", "Ramos", "Aquino", "Castillo", "Navarro", "Domingo", "Salazar", "Dizon", "Rivera", "Lim", "Tan", "Gomez"];
const TINTS = ["#f6e7a1", "#e8c9b7", "#cfe0c7", "#c9d7e8", "#e9d3e6", "#f0d2a8", "#d9d2c3"];
const CITIES = ["Cebu City", "Quezon City", "Davao City", "Manila", "Iloilo City", "Cagayan de Oro", "Baguio", "Makati", "Bacolod", "Tagbilaran"];

/** A steady pseudo-random number for sample data, from a seed. */
const rnd = (n: number) => {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};
const pick = <T,>(list: readonly T[], n: number) => list[Math.floor(rnd(n) * list.length)];

const STATUSES: UserStatus[] = ["active", "active", "active", "active", "active", "active", "active", "warned", "suspended", "banned"];

export const USERS: AdminUser[] = FIRST.map((first, i) => {
  const last = pick(LAST, i + 3);
  const base = first.toLowerCase();
  const username = i % 3 === 0 ? base : i % 3 === 1 ? `${base}.${last.toLowerCase().slice(0, 3)}` : `${base}_${10 + i}`;
  const extensions = rnd(i + 11) < 0.35 ? 1 + Math.floor(rnd(i + 12) * 4) : 0;
  const revealsBought = rnd(i + 13) < 0.3 ? 1 + Math.floor(rnd(i + 14) * 3) : 0;
  const reportsAgainst = rnd(i + 15) < 0.25 ? 1 + Math.floor(rnd(i + 16) * 6) : 0;
  return {
    username,
    name: `${first} ${last}`,
    email: `${username.replace(/[._]/g, "")}@sample.ph`,
    tint: pick(TINTS, i),
    joined: 1 + Math.floor(rnd(i + 1) * 180),
    lastSeen: Math.floor(rnd(i + 2) * 400),
    extensions,
    revealsBought,
    notesOnWall: Math.floor(rnd(i + 4) * 90),
    notesPinned: Math.floor(rnd(i + 5) * 40),
    friends: Math.floor(rnd(i + 6) * 60),
    visits: 20 + Math.floor(rnd(i + 7) * 4000),
    reportsAgainst,
    reportsMade: Math.floor(rnd(i + 17) * 4),
    status: reportsAgainst > 4 ? pick(STATUSES.slice(7), i) : pick(STATUSES, i + 8),
    verified: i === 1 || i === 9,
    private: rnd(i + 18) < 0.2,
    closed: rnd(i + 19) < 0.08,
    signup: rnd(i + 20) < 0.55 ? "google" : "email",
    spent: extensions * PRICES.extension + revealsBought * PRICES.reveal,
    city: pick(CITIES, i + 22),
  } satisfies AdminUser;
}).map((u, i, all) => ({ ...u, invitedBy: i > 5 && rnd(i + 21) < 0.45 ? all[Math.floor(rnd(i + 23) * 5)].username : undefined }));

export const userBy = (username: string) => USERS.find((u) => u.username === username);

/* -------------------------------------------------------------- Reports */

export type ReportReason = "It's hurtful or bullying" | "It shares someone's private info" | "It's spam" | "Something else";
export type ReportStatus = "open" | "removed" | "dismissed" | "escalated";

export type Report = {
  id: string;
  /** The reported note. */
  noteId: string;
  message: string;
  /** Who really pinned it: the admin sees this even when it's anonymous. */
  sender: string;
  anonymous: boolean;
  /** Whose wall it's on. */
  wall: string;
  reporter: string;
  reason: ReportReason;
  details?: string;
  /** Hours ago. */
  at: number;
  status: ReportStatus;
  /** Others who reported the same note. */
  alsoReported: number;
};

const REPORTED: [string, ReportReason, string?][] = [
  ["Nobody likes you, just leave the group already.", "It's hurtful or bullying", "This is the third one this week."],
  ["Her number is 0917 555 0142, text her lol", "It shares someone's private info"],
  ["FREE LOAD!!! click bit.ly/promo-load-ph now", "It's spam"],
  ["You only got in because of your dad.", "It's hurtful or bullying"],
  ["I know where you live, nice gate btw", "It shares someone's private info", "Feels like a threat."],
  ["Follow my page for free followers!!", "It's spam"],
  ["Ang pangit mo talaga haha", "It's hurtful or bullying"],
  ["Your ex told me everything about you.", "Something else", "Not sure if this breaks a rule, but it upset her."],
  ["Buy cheap shoes at my shop, DM me", "It's spam"],
  ["Everyone at school is laughing at your post.", "It's hurtful or bullying"],
  ["Here's his full address: Lot 4 Blk 2...", "It shares someone's private info"],
  ["lol fake friend", "Something else"],
];

export const REPORTS: Report[] = REPORTED.map(([message, reason, details], i) => ({
  id: `r${101 + i}`,
  noteId: `n${900 + i}`,
  message,
  sender: USERS[(i * 7 + 3) % USERS.length].username,
  anonymous: i % 3 !== 2,
  wall: USERS[(i * 5 + 1) % USERS.length].username,
  reporter: USERS[(i * 11 + 4) % USERS.length].username,
  reason,
  details,
  at: Math.floor(rnd(i + 40) * 96),
  status: i < 8 ? "open" : i === 8 ? "removed" : i === 9 ? "dismissed" : i === 10 ? "removed" : "escalated",
  alsoReported: Math.floor(rnd(i + 41) * 5),
}));

/* ------------------------------------------------------------- Feedback */

export type AdminFeedback = Feedback;

/** Sample feedback; the real list also takes what was sent on this device (see allFeedback). */
export const FEEDBACK: AdminFeedback[] = (
  [
    ["suggestion", "A dark mode for night owls please!", 2],
    ["problem", "My photo didn't save the first time I uploaded it.", 5],
    ["suggestion", "Let me pin a song or a voice note on a wall.", 9],
    ["other", "Love Pinnly, my barkada uses it every birthday now.", 12],
    ["problem", "Snapshot image cut off my long username.", 20],
    ["suggestion", "Could Reveal be cheaper if I buy a few at once?", 30],
    ["problem", "On my old phone the wall is slow when zooming.", 44],
    ["suggestion", "Schedule a note to appear on their birthday.", 60],
    ["other", "How do I delete my account for good?", 75],
  ] as const
).map(([kind, message, hours], i) => ({
  id: `f${201 + i}`,
  kind,
  message,
  page: i % 2 ? "/wall" : `/w/${USERS[i].username}`,
  username: USERS[(i * 3 + 2) % USERS.length].username,
  reply: i % 3 !== 1,
  at: Date.now() - hours * 3600_000,
  status: i < 4 ? "new" : i === 4 ? "fixed" : i === 5 ? "planned" : i === 6 ? "read" : i === 7 ? "planned" : "closed",
}));

/** Sample feedback plus anything sent from this device's Feedback & suggestions. */
export function allFeedback(): AdminFeedback[] {
  const v = readJSON(local, "pinnly:feedback");
  const sent = Array.isArray(v)
    ? (v.filter((f) => isRecord(f) && typeof f.id === "string" && typeof f.message === "string" && Number.isFinite(f.at)) as AdminFeedback[])
    : [];
  return [...sent, ...FEEDBACK].sort((a, b) => b.at - a.at);
}

/* --------------------------------------------------------------- Income */

export type Product = "extension" | "reveal";
export type PaymentStatus = "paid" | "refunded" | "failed";

export type Payment = {
  id: string;
  username: string;
  product: Product;
  amount: number;
  method: "GCash" | "Maya" | "Card";
  /** Days ago (fractional). */
  at: number;
  status: PaymentStatus;
  /** The payment provider's reference. */
  ref: string;
};

export const PAYMENTS: Payment[] = Array.from({ length: 120 }, (_, i) => {
  const product: Product = rnd(i + 60) < 0.62 ? "extension" : "reveal";
  const r = rnd(i + 61);
  return {
    id: `p${3001 + i}`,
    username: USERS[Math.floor(rnd(i + 62) * USERS.length)].username,
    product,
    amount: PRICES[product],
    method: r < 0.6 ? "GCash" : r < 0.85 ? "Maya" : "Card",
    // More recent days have more sales: the site is growing.
    at: Math.round(90 * rnd(i + 63) ** 1.6 * 10) / 10,
    status: rnd(i + 64) < 0.04 ? "refunded" : rnd(i + 65) < 0.04 ? "failed" : "paid",
    ref: `PX-${(48213 + i * 37).toString(36).toUpperCase()}`,
  } satisfies Payment;
}).sort((a, b) => a.at - b.at);

/** Free rewards given (not income, but worth knowing what they'd have cost). */
export const REWARDS_GIVEN = { extensions: 6, reveals: 2 };

/* ------------------------------------------------------- Walls and notes */

export type AdminNote = {
  id: string;
  wall: string;
  /** The real sender, even when anonymous. */
  sender: string;
  anonymous: boolean;
  message: string;
  /** Hours ago. */
  at: number;
  /** Hidden by the team (not deleted: it can come back). */
  hidden: boolean;
  /** Times reported. */
  reports: number;
};

const LINES = [
  "Happy birthday! Thanks for always saving me a seat.",
  "You make every group project feel easy. Salamat!",
  "I admire how brave you are.",
  "Kape again soon? I miss our long talks.",
  "Nobody likes you, just leave the group already.",
  "FREE LOAD!!! click bit.ly/promo-load-ph now",
  "You're the funniest person I know, no contest.",
  "Thank you for staying up with me before the exam.",
  "Ang pangit mo talaga haha",
  "Proud of you for finishing the marathon!",
  "Your laugh is the best sound in the room.",
  "Her number is 0917 555 0142, text her lol",
];

export const NOTES: AdminNote[] = Array.from({ length: 36 }, (_, i) => ({
  id: `n${700 + i}`,
  wall: USERS[(i * 3) % USERS.length].username,
  sender: USERS[(i * 7 + 5) % USERS.length].username,
  anonymous: rnd(i + 80) < 0.55,
  message: LINES[i % LINES.length],
  at: Math.floor(rnd(i + 81) * 300),
  hidden: false,
  reports: [4, 5, 8, 11].includes(i % LINES.length) ? 1 + Math.floor(rnd(i + 82) * 5) : 0,
}));

/* --------------------------------------------------------- Site and team */

export type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: "everyone" | "free" | "wall-plus";
  /** Epoch ms. */
  at: number;
  active: boolean;
};

export const ANNOUNCEMENTS: Announcement[] = [
  { id: "a1", title: "Wall+ is now ₱49", body: "Each extension is now ₱49, one-time. More room, same love.", audience: "everyone", at: Date.now() - 2 * 86400_000, active: true },
  { id: "a2", title: "Rewards are here", body: "Reach your first 20 friends for a free extension, 40 for a free Reveal.", audience: "everyone", at: Date.now() - 9 * 86400_000, active: false },
];

export type SiteSettings = {
  /** The whole site shows "back soon" to everyone but the admin. */
  maintenance: boolean;
  signups: boolean;
  /** Visitors may pin anonymously. */
  anonymous: boolean;
  /** Notes with these words are held for review before they show. */
  blockedWords: string[];
  prices: { extension: number; reveal: number };
  rewards: { extensionAt: number; revealAt: number };
  /** New accounts must wait this many hours before pinning (stops throwaway trolls). */
  newAccountWait: number;
  /** Most notes one account may pin in an hour. */
  pinsPerHour: number;
};

export const SETTINGS: SiteSettings = {
  maintenance: false,
  signups: true,
  anonymous: true,
  blockedWords: ["bit.ly", "free load", "0917"],
  prices: { extension: 49, reveal: 99 },
  rewards: { extensionAt: 20, revealAt: 40 },
  newAccountWait: 0,
  pinsPerHour: 20,
};

/* ------------------------------------------------------------ Helpers */

export const peso = (n: number) => `₱${n.toLocaleString("en-US")}`;

/** "just now", "5m ago", "3h ago", "2d ago", from hours ago. */
export function agoHours(h: number) {
  if (h < 1 / 60) return "just now";
  if (h < 1) return `${Math.round(h * 60)}m ago`;
  if (h < 24) return `${Math.round(h)}h ago`;
  const d = Math.round(h / 24);
  return d < 60 ? `${d}d ago` : `${Math.round(d / 30)}mo ago`;
}

export const agoMs = (at: number) => agoHours((Date.now() - at) / 3600_000);
