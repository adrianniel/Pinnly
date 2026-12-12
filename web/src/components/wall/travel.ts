/*
 * Going to another wall looks like the landing page going to a section: the
 * wall you're on glides off across the dots, and the next one glides in, as if
 * they were far-off parts of one big wall. Only a transition: every wall is
 * still its own page, and nothing is shared between them. To keep it one
 * smooth run: the next page is fetched as the glide starts, the wall going
 * keeps moving (at the speed it reached) until the next one is up, and that
 * one is already placed where its glide starts before it's first drawn.
 */

export const TRAVEL = "wall-travel";
/** Where the next wall comes in from, in screen px: left by the wall that went. */
export const ARRIVE = "pinnly:arrive";
/** Each half of the trip, ms: together, the landing page's 1.4 s glide. */
export const TRAVEL_MS = 700;

/** Go to a wall. The wall on screen, if there is one, glides off first and then calls `push`. */
export function travelTo(href: string, push: (href: string) => void, prefetch?: (href: string) => void) {
  prefetch?.(href);
  const ev = new CustomEvent(TRAVEL, { cancelable: true, detail: { go: () => push(href) } });
  if (window.dispatchEvent(ev)) push(href);
}
