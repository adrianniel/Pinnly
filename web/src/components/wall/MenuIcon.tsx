/*
 * The menu's icons: one line drawing each, in the ink of the text around
 * them, on a 24 × 24 grid with round ends, like the rest of the site's
 * strokes. No tile behind them. Each has a part (class "mi-move") that moves
 * when its row is hovered: the gear turns, the gift's lid lifts, the pin
 * presses in... (the motions are in globals.css, under .menu-item:hover).
 */

export type MenuIconName = "edit" | "topics" | "plan" | "friends" | "rewards" | "pinned" | "profile" | "settings" | "feedback";

const PATHS: Record<MenuIconName, React.ReactNode> = {
  // Moving notes around: a note, with arrows that spread on hover.
  edit: (
    <>
      <rect x="8" y="8" width="8" height="8" rx="1.2" />
      <g className="mi-move">
        <path d="M12 2.5v3M10.3 4.2 12 2.5l1.7 1.7" />
        <path d="M12 21.5v-3M10.3 19.8 12 21.5l1.7-1.7" />
        <path d="M2.5 12h3M4.2 10.3 2.5 12l1.7 1.7" />
        <path d="M21.5 12h-3M19.8 10.3 21.5 12l-1.7 1.7" />
      </g>
    </>
  ),
  // A tag, that swings on its hole.
  topics: (
    <g className="mi-move">
      <path d="M3.5 12.3V4.8c0-.7.6-1.3 1.3-1.3h7.5l8 8a1.3 1.3 0 0 1 0 1.8l-7.2 7.2a1.3 1.3 0 0 1-1.8 0z" />
      <circle cx="8.2" cy="8.2" r="1.5" />
    </g>
  ),
  // The wall, and a square more that slides into place.
  plan: (
    <>
      <rect x="2.8" y="5.5" width="10" height="13" rx="1.2" />
      <path d="M7.8 9.8v4.4M5.6 12H10" />
      <path className="mi-move" d="M16 5.5h3.9c.7 0 1.3.6 1.3 1.2v10.6c0 .6-.6 1.2-1.3 1.2H16" strokeDasharray="2.2 2.2" />
    </>
  ),
  // Two people; the second steps in.
  friends: (
    <>
      <circle cx="9" cy="8.2" r="3.2" />
      <path d="M3.2 19.8c.5-3.2 2.8-5.2 5.8-5.2s5.3 2 5.8 5.2" />
      <g className="mi-move">
        <path d="M15.3 5.3a3.1 3.1 0 0 1 0 5.9" />
        <path d="M17.4 14.9c1.8.7 3 2.4 3.4 4.9" />
      </g>
    </>
  ),
  // A gift; its lid and bow lift.
  rewards: (
    <>
      <path d="M4.5 11.5v7.8c0 .7.6 1.2 1.2 1.2h12.6c.6 0 1.2-.5 1.2-1.2v-7.8M12 11.5v9" />
      <g className="mi-move">
        <rect x="3" y="8" width="18" height="3.5" rx="1" />
        <path d="M12 8c-2.2 0-4.8-.9-4.8-3 0-1.3 1.2-2.2 2.4-1.7C11 3.9 12 6 12 8c0-2 1-4.1 2.4-4.7 1.2-.5 2.4.4 2.4 1.7 0 2.1-2.6 3-4.8 3Z" />
      </g>
    </>
  ),
  // A push pin, pressed in on hover.
  pinned: (
    <g className="mi-move">
      <path d="M8.5 3.2h7M9.5 3.2v5.5l-3 3.6h11l-3-3.6V3.2" />
      <path d="M12 12.3v8.5" />
    </g>
  ),
  // A person in a frame, like the wall's photo; they look up.
  profile: (
    <>
      <rect x="3.8" y="3" width="16.4" height="18" rx="1.6" />
      <g className="mi-move">
        <circle cx="12" cy="9.8" r="2.9" />
        <path d="M6.9 18c.7-2.5 2.7-4 5.1-4s4.4 1.5 5.1 4" />
      </g>
    </>
  ),
  // A speech bubble with a spark of an idea in it; the spark lights up.
  feedback: (
    <>
      <path d="M4.5 4h15c.8 0 1.5.7 1.5 1.5v9.5c0 .8-.7 1.5-1.5 1.5H10l-4.5 3.8v-3.8h-1c-.8 0-1.5-.7-1.5-1.5V5.5C3 4.7 3.7 4 4.5 4Z" />
      <path className="mi-move" d="M12 7.2v1.6M12 12.6v.1M9.2 8.4l1 1M14.8 8.4l-1 1" />
    </>
  ),
  // A gear, that turns.
  settings: (
    <g className="mi-move">
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5" />
      <circle cx="12" cy="12" r="6.6" />
    </g>
  ),
};

export function MenuIcon({ name }: { name: MenuIconName }) {
  return (
    <svg data-icon={name} viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
