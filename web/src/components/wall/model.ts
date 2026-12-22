/*
 * What walls, notes and people look like to the pages, and the small sums
 * they share. Nothing here is kept: the API has the real thing.
 */

import type { NoteColor } from "../heroNotes";

export type Side = "top" | "right" | "bottom" | "left";
export type Plan = "free" | "plus";

/** A free wall is one square this size, in wall px; each Wall+ extension adds another beside it. */
export const WALL = 1200;
/** The space shown past the border: no note can be pinned there. */
export const OUTSIDE = 320;
/** Free walls may delete this many notes; Wall+ has no limit. */
export const FREE_DELETES = 5;

export const REACTIONS = ["❤️", "🥹", "😂", "👏", "🫶"] as const;

export type Person = {
  name: string;
  username: string;
  /** Where their photo is, if they have one you may see. */
  photo?: string | null;
};

export type WallNote = {
  id: string;
  message: string;
  /** Who pinned it, or null when anonymous. */
  from: string | null;
  /** The name they signed it with instead of their account's: shown, but not linked to it. */
  name?: string;
  /** What it's about, from the wall's topics (Wall+). */
  topic?: string;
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
  pinnedAt: string;
  /** The author's name and photo; and that an anonymous sender left a clue (free walls aren't told what it is). */
  fromName?: string;
  fromPhoto?: string;
  hasHint?: boolean;
  /** Who really pinned it, once you've revealed it. No username: they've deleted their account. */
  revealed?: { username: string | null; name: string; photo?: string };
};

/** How a note is signed. */
export const signedBy = (n: WallNote) => n.name ?? (n.from ? `@${n.from}` : "Anonymous");

/** Every wall starts with these topics; Wall+ owners can add their own. */
export const DEFAULT_TOPICS = ["Personality", "Messages", "Confessions", "Memories", "Thank you"];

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
  notes: WallNote[];
  /** Friends only, and you aren't one: just their name. */
  locked: boolean;
  /** Where their photo is pinned. */
  photoAt: { x: number; y: number };
  topics: string[];
  madeAt: string;
};

/**
 * Notes past your border, waiting for you to extend that way. None: a note
 * can only be pinned inside the wall, so this stays empty.
 */
export const MY_WAITING: (WallNote & { side: Side })[] = [];

export type PinnedByMe = {
  id: string;
  /** Whose wall it's on. */
  wall: string;
  message: string;
  anonymous: boolean;
  color: NoteColor;
  ago: number;
  /** The team looks at it before it goes up. */
  held?: boolean;
  /** Outside their border, waiting for them to extend. */
  waiting?: boolean;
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

/** Whether a box on the wall stays inside its squares, this far from the edge. The corners tell: the wall is a cross. */
export const boxInside = (extensions: Side[], { l, t, r, b }: { l: number; t: number; r: number; b: number }, gap = 8) =>
  [l - gap, r + gap].every((x) => [t - gap, b + gap].every((y) => insideWall(extensions, x, y)));

/** How big the wall is, in words. */
export const sizeText = (extensions: Side[]) => `${extensions.length ? `${extensions.length + 1} × ` : ""}1,200 × 1,200 px`;

/** When a note was pinned or a wall made, numbers only: 12/10/26. */
export const dateOf = (iso: string) => {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getMonth() + 1)}/${two(d.getDate())}/${two(d.getFullYear() % 100)}`;
};
export const agoText = (days: number) => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);
