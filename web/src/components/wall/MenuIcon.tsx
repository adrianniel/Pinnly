/*
 * The menu's icons: one line drawing each, in the ink of the text around
 * them, on a 20 × 20 grid with round ends, like the rest of the site's
 * strokes. In place of emoji, which look different on every phone.
 */

export type MenuIconName = "edit" | "topics" | "plan" | "friends" | "rewards" | "pinned" | "profile" | "settings";

const PATHS: Record<MenuIconName, React.ReactNode> = {
  // Moving notes around: arrows four ways.
  edit: <path d="M10 2.8v14.4M2.8 10h14.4M7.8 5 10 2.8 12.2 5M7.8 15l2.2 2.2 2.2-2.2M5 7.8 2.8 10 5 12.2M15 7.8l2.2 2.2-2.2 2.2" />,
  // A tag.
  topics: (
    <>
      <path d="M3.2 10.4V4.2c0-.6.4-1 1-1h6.2l6.4 6.4a1 1 0 0 1 0 1.4l-5.8 5.8a1 1 0 0 1-1.4 0z" />
      <circle cx="7" cy="7" r="1.3" />
    </>
  ),
  // The wall, with one more square added.
  plan: (
    <>
      <rect x="2.8" y="5" width="8" height="10" rx="1" />
      <path d="M13.5 5h2.7a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-2.7" strokeDasharray="2 2" />
      <path d="M6.8 8.2v3.6M5 10h3.6" />
    </>
  ),
  // Two people.
  friends: (
    <>
      <circle cx="7.5" cy="7" r="2.7" />
      <path d="M2.8 16.5c.4-2.6 2.3-4.3 4.7-4.3s4.3 1.7 4.7 4.3" />
      <path d="M12.6 4.6a2.6 2.6 0 0 1 0 5M14.4 12.5c1.5.5 2.5 1.9 2.8 4" />
    </>
  ),
  // A gift.
  rewards: (
    <>
      <rect x="3" y="8" width="14" height="9" rx="1" />
      <path d="M2.5 8h15M10 8v9" />
      <path d="M10 8C8.2 8 6 7.2 6 5.5 6 4.4 7 3.7 8 4.1 9.2 4.6 10 6.4 10 8c0-1.6.8-3.4 2-3.9 1-.4 2 .3 2 1.4C14 7.2 11.8 8 10 8Z" />
    </>
  ),
  // A push pin.
  pinned: (
    <>
      <path d="M7 3h6M8 3v4.5L5.5 10.5h9L12 7.5V3" />
      <path d="M10 10.5V17" />
    </>
  ),
  // A person in a frame, like the wall's photo.
  profile: (
    <>
      <rect x="3.2" y="2.8" width="13.6" height="14.4" rx="1.4" />
      <circle cx="10" cy="8.2" r="2.4" />
      <path d="M5.8 15c.6-2 2.2-3.2 4.2-3.2s3.6 1.2 4.2 3.2" />
    </>
  ),
  // A gear.
  settings: (
    <>
      <circle cx="10" cy="10" r="2.6" />
      <path d="M10 2.6v2M10 15.4v2M17.4 10h-2M4.6 10h-2M15.2 4.8l-1.4 1.4M6.2 13.8l-1.4 1.4M15.2 15.2l-1.4-1.4M6.2 6.2 4.8 4.8" />
      <circle cx="10" cy="10" r="5.4" />
    </>
  ),
};

export function MenuIcon({ name }: { name: MenuIconName }) {
  return (
    <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
