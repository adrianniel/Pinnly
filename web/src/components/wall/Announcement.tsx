"use client";

import { useState, useSyncExternalStore } from "react";
import { useSite } from "../site";
import { local } from "../storage";
import type { Plan } from "./model";

/* A short note from the team, taped across the top of your own wall until you close it. */

/** The last one closed, for each kind of wall it was closed on. */
const KEY = "pinnly:announcement-closed";

export function Announcement({ plan, low }: { plan: Plan; low?: boolean }) {
  const item = useSite().announcements[plan];
  const kept = useSyncExternalStore(
    () => () => {},
    () => local.get(KEY),
    () => null,
  );
  const [closed, setClosed] = useState<string | null>(null);
  if (!item || item.id === closed || item.id === kept) return null;
  return (
    <aside className={`announce ${low ? "is-low" : ""}`} aria-label="From the Pinnly team">
      <p className="announce-from">From Pinnly</p>
      <p className="announce-title">{item.title}</p>
      <p className="announce-body">{item.body}</p>
      <button
        type="button"
        className="announce-close"
        aria-label="Close"
        onClick={() => {
          local.set(KEY, item.id);
          setClosed(item.id);
        }}
      >
        ×
      </button>
    </aside>
  );
}
