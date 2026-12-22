import { bad } from '../http.js'

/*
 * The room on a wall. Notes stay inside it and never overlap each other or
 * the photo. The web checks the same before it asks; this is what decides.
 */

/** A free wall is a square this size, (0, 0) in its middle; each extension is another, past the last on its side. */
const WALL = 1200
export type Side = 'top' | 'right' | 'bottom' | 'left'
/** Every note is this wide (.pnote on the web); its height depends on its words. */
export const NOTE_WIDTH = 200
/** Positions are whole px, and browsers measure text a hair differently. */
const SLACK = 2

export type Box = { x: number; y: number; width: number; height: number; tilt: number }
type Rect = { l: number; t: number; r: number; b: number }

/** The upright box around a note, tilt included. */
function rectOf({ x, y, width, height, tilt }: Box): Rect {
  const a = (Math.abs(tilt) * Math.PI) / 180
  const w = (width * Math.cos(a) + height * Math.sin(a)) / 2
  const h = (width * Math.sin(a) + height * Math.cos(a)) / 2
  return { l: x - w, t: y - h, r: x + w, b: y + h }
}

/** The photo with its @username, bio and button, hung from its pin: as .mywall-center on the web, at its smallest. */
function photoRect(at: { x: number; y: number }, bio: string): Rect {
  const h = bio ? 314 : 270
  return { l: at.x - 90, r: at.x + 90, t: at.y - h * 0.6, b: at.y + h * 0.4 }
}

const hit = (a: Rect, b: Rect) => a.l < b.r - SLACK && a.r > b.l + SLACK && a.t < b.b - SLACK && a.b > b.t + SLACK
/** How far the wall goes each way from its middle. */
function reach(sides: Side[]) {
  const far = (s: Side) => WALL / 2 + WALL * sides.filter((x) => x === s).length + SLACK
  return { l: far('left'), t: far('top'), r: far('right'), b: far('bottom') }
}
/** The wall is a cross: extensions go straight out from the first square, never round its corners. */
function inside(r: Rect, sides: Side[]) {
  const far = reach(sides)
  const half = WALL / 2 + SLACK
  const across = r.l >= -far.l && r.r <= far.r && r.t >= -half && r.b <= half
  const down = r.t >= -far.t && r.b <= far.b && r.l >= -half && r.r <= half
  return across || down
}

/** Why these notes can't sit on the wall like this, if they can't. Only `moved` ones are checked, against everything. */
export function problem(notes: (Box & { id: string })[], moved: Set<string>, photo: { x: number; y: number }, bio: string, sides: Side[]): 'outside' | 'overlap' | null {
  const all = notes.map((n) => ({ id: n.id, rect: rectOf(n) }))
  const face = photoRect(photo, bio)
  for (const n of all) {
    if (!moved.has(n.id)) continue
    if (!inside(n.rect, sides)) return 'outside'
    if (hit(n.rect, face)) return 'overlap'
    if (all.some((o) => o !== n && hit(n.rect, o.rect))) return 'overlap'
  }
  return null
}

/** The free spot nearest to where a note was, for putting it back up; null when the wall is full. `others` are the notes up now. */
export function nearestSpot(others: (Box & { id: string })[], note: Box, photo: { x: number; y: number }, bio: string, sides: Side[]) {
  const fits = (at: { x: number; y: number }) => !problem([...others, { ...note, ...at, id: '' }], new Set(['']), photo, bio, sides)
  if (fits(note)) return { x: note.x, y: note.y }
  const spots: { x: number; y: number }[] = []
  const { l, t, r, b } = reach(sides)
  for (let x = -l; x <= r; x += 20) for (let y = -t; y <= b; y += 20) if (Math.abs(x) <= WALL / 2 || Math.abs(y) <= WALL / 2) spots.push({ x: Math.round(x), y: Math.round(y) })
  const far = (p: { x: number; y: number }) => (p.x - note.x) ** 2 + (p.y - note.y) ** 2
  return spots.sort((a, b) => far(a) - far(b)).find(fits) ?? null
}

/** The photo itself stays on the wall. */
export const photoFits = (at: { x: number; y: number }, bio: string, sides: Side[]) => inside(photoRect(at, bio), sides)

/** What wouldn't fit on the wall with only these extensions, in words; "" when all of it does. */
export function outside(notes: Box[], photo: { x: number; y: number }, bio: string, sides: Side[]) {
  const n = notes.filter((b) => !inside(rectOf(b), sides)).length
  return [n && `${n} ${n === 1 ? 'note' : 'notes'}`, !photoFits(photo, bio, sides) && 'their photo'].filter(Boolean).join(' and ')
}

/** A whole number of wall px from the request. */
export function px(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 100_000) throw bad('place', "That spot doesn't look right.")
  return Math.round(v)
}

/**
 * How tall a note is, as the browser drew it. It can't claim to be smaller
 * than its words could ever be: that would let notes be piled up.
 */
export function heightFrom(v: unknown, message: string): number {
  const least = 78 + 19 * Math.max(1, Math.ceil(message.length / 52))
  const h = px(v)
  if (h < least || h > 700) throw bad('place', "That note's size doesn't look right.")
  return h
}
