"use client";

/** Where a section's Back button asks the landing wall to go. */
export const WALL_HOME = "landing-home";

/**
 * A small ember button under a section's title, like Get started but mini:
 * back to the start of the wall (the landing wall glides there).
 */
export function BackHome() {
  return (
    <button type="button" className="back-home" data-stay onClick={() => window.dispatchEvent(new Event(WALL_HOME))}>
      <span aria-hidden>←</span> Back
    </button>
  );
}
