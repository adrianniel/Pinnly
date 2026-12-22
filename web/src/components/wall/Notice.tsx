"use client";

import { useEffect, useState } from "react";

/* A short note at the bottom of a wall: something didn't go through, or (`good`) it did. */

const EVENT = "pinnly-notice";

export const tell = (text: string, good = false) => window.dispatchEvent(new CustomEvent(EVENT, { detail: { text, good } }));

export function Notice() {
  /** `n` counts them, so the same words twice still start over. */
  const [note, setNote] = useState({ text: "", good: false, n: 0 });
  useEffect(() => {
    const show = (e: Event) => setNote((was) => ({ ...(e as CustomEvent<{ text: string; good: boolean }>).detail, n: was.n + 1 }));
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
      {note.text && <p className={`join-note ${note.good ? "" : "is-error"}`}>{note.text}</p>}
    </div>
  );
}
