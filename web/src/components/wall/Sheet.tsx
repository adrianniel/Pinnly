"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

/** A note pinned over the page, for a choice or a form: closes on Escape, on the ×, or a click outside. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Callers pass a new onClose on every render; keep the latest without re-running the effect,
  // which would pull focus back to the dialog (e.g. out of the textarea on each keystroke).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", key);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="sheet-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`sheet join-card ${wide ? "is-wide" : ""}`} role="dialog" aria-modal aria-label={title} tabIndex={-1}>
        <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
        {children}
      </div>
    </div>
  );
}
