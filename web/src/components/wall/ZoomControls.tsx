"use client";

import { PakoBuddy } from "./PakoBuddy";

/*
 * The wall's controls, like the portfolio pinboard's: zoom in and out, back
 * to the middle, or fit the whole wall. Pinching, Ctrl/⌘ + scroll and the
 * + / − / 0 keys do the same. Pako perches on top of them.
 */
export function ZoomControls({
  zoom,
  onIn,
  onOut,
  onHome,
  onFit,
  hidden,
  pako = true,
}: {
  zoom: number;
  onIn: () => void;
  onOut: () => void;
  onHome: () => void;
  onFit: () => void;
  hidden?: boolean;
  /** Pako, perched on top (not while he's busy elsewhere, like your wall's tour). */
  pako?: boolean;
}) {
  return (
    <div className={`zoom-controls no-drag ${hidden ? "is-hidden" : ""}`} role="group" aria-label="Wall view">
      {pako && !hidden && <PakoBuddy />}
      <button type="button" onClick={onIn} aria-label="Zoom in" title="Zoom in (+)">
        +
      </button>
      <span className="zoom-level" aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>
      <button type="button" onClick={onOut} aria-label="Zoom out" title="Zoom out (−)">
        −
      </button>
      <span className="zoom-rule" aria-hidden />
      <button type="button" onClick={onHome} aria-label="Back to the middle" title="Back to the middle (0)">
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
          <circle cx="10" cy="10" r="5" />
          <circle cx="10" cy="10" r="1.2" fill="currentColor" />
          <path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3" />
        </svg>
      </button>
      <button type="button" onClick={onFit} aria-label="See the whole wall" title="See the whole wall">
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 7.5V3h4.5M12.5 3H17v4.5M17 12.5V17h-4.5M7.5 17H3v-4.5" />
        </svg>
      </button>
    </div>
  );
}
