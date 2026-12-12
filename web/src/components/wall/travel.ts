/*
 * Going to another wall looks like the landing page going to a section: the
 * wall you're on glides off across the dots, and the next one glides in, as if
 * they were far-off parts of one big wall. Only a transition: every wall is
 * still its own page.
 */

export const TRAVEL = "wall-travel";
/** Where the next wall comes in from, in screen px: left by the wall that went. */
export const ARRIVE = "pinnly:arrive";
/** Each half of the trip, ms: together, the landing page's 1.4 s glide. */
export const TRAVEL_MS = 700;

/** Go to a wall. The wall on screen, if there is one, glides off first and then calls `push`. */
export function travelTo(href: string, push: (href: string) => void) {
  const ev = new CustomEvent(TRAVEL, { cancelable: true, detail: { go: () => push(href) } });
  if (window.dispatchEvent(ev)) push(href);
}
