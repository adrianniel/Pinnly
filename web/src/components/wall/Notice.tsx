"use client";

import { useEffect, useState } from "react";

/* A short note at the bottom of a wall when something didn't go through. */

const EVENT = "pinnly-notice";

export const tell = (text: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: text }));

export function Notice() {
  /** `n` counts them, so the same words twice still start over. */
  const [note, setNote] = useState({ text: "", n: 0 });
  useEffect(() => {
    const show = (e: Event) => setNote((was) => ({ text: String((e as CustomEvent).detail), n: was.n + 1 }));
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);
  useEffect(() => {
    if (!note.text) return;
    const t = window.setTimeout(() => setNote((was) => ({ ...was, text: "" })), 6000);
    return () => clearTimeout(t);
  }, [note]);
  return (
    <div className="wall-notice" role="alert">
      {note.text && <p className="join-note is-error">{note.text}</p>}
    </div>
  );
}
