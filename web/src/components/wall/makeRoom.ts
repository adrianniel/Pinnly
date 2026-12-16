/*
 * Moving your photo on your wall: the notes it would cover step aside. Each
 * one goes to the nearest free spot, heading away from the photo first,
 * inside the wall and clear of the photo and every other note. Notes the
 * photo doesn't touch stay where they are.
 */

/** A rectangle in wall px. */
export type Rect = { l: number; t: number; r: number; b: number };
/** A note: its centre and size, in wall px. */
export type Spot = { id: string; x: number; y: number; w: number; h: number };

/** The space kept around the photo and between notes. */
const GAP = 16;
/** How far apart the spots tried are. */
const STEP = 18;
/** How many directions are tried at each distance. */
const TURNS = 24;

const rectOf = (s: { x: number; y: number; w: number; h: number }): Rect => ({
  l: s.x - s.w / 2,
  t: s.y - s.h / 2,
  r: s.x + s.w / 2,
  b: s.y + s.h / 2,
});

const hits = (a: Rect, b: Rect, gap = GAP) => a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;

/**
 * Where the notes covered by `keep` go. Returns their new centres by id, or
 * null when there isn't room for all of them (the wall is too full there).
 * `half` is half the wall's width: the wall runs from -half to half.
 */
export function makeRoom(notes: Spot[], keep: Rect, half: number): Map<string, { x: number; y: number }> | null {
  const moved = new Map<string, { x: number; y: number }>();
  const covered = notes.filter((n) => hits(rectOf(n), keep));
  if (!covered.length) return moved;

  // Everything that stays put: the photo, and the notes it doesn't touch.
  const taken: Rect[] = [keep, ...notes.filter((n) => !covered.includes(n)).map(rectOf)];
  const mid = { x: (keep.l + keep.r) / 2, y: (keep.t + keep.b) / 2 };
  const inside = (r: Rect) => r.l >= -half + 8 && r.r <= half - 8 && r.t >= -half + 8 && r.b <= half - 8;

  // The nearest to the photo's middle first: they have the furthest to go.
  const order = [...covered].sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
  for (const n of order) {
    // Away from the photo first, then round both ways from there.
    const away = Math.atan2(n.y - mid.y, n.x - mid.x);
    let found: { x: number; y: number } | null = null;
    for (let d = STEP; d <= half * 2 && !found; d += STEP) {
      for (let k = 0; k < TURNS && !found; k++) {
        const turn = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
        const a = away + (turn * 2 * Math.PI) / TURNS;
        const at = { x: Math.round(n.x + Math.cos(a) * d), y: Math.round(n.y + Math.sin(a) * d) };
        const r = rectOf({ ...at, w: n.w, h: n.h });
        if (inside(r) && !taken.some((o) => hits(r, o))) found = at;
      }
    }
    if (!found) return null;
    moved.set(n.id, found);
    taken.push(rectOf({ ...found, w: n.w, h: n.h }));
  }
  return moved;
}
