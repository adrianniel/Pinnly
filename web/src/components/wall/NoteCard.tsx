"use client";

import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { pinnedOn, REACTIONS, type Plan, type WallNote } from "./sample";

/*
 * A note pinned on a wall. Its actions (react, share, who pinned it) stay out
 * of the way: they show on hover, or when you tap the note on a phone.
 *
 * The owner sees: reactions (Wall+), share as a story, and for anonymous
 * notes the sender's hint (Wall+) and Reveal (₱99 a note).
 * A visitor sees: the owner's reaction, share, and report.
 */

type Props = {
  note: WallNote;
  viewer: "owner" | "visitor";
  /** The wall owner's plan: Free locks reactions and hints. */
  plan: Plan;
  owner: string;
  editing?: boolean;
  /** A visitor's view of a note past the border: it waits for the owner to extend. */
  waiting?: boolean;
  /** Can't be read yet: someone else's note waiting past the border. */
  sealed?: boolean;
  onReact?: (note: WallNote, emoji: string | null) => void;
  onShare?: (note: WallNote) => void;
  onReveal?: (note: WallNote) => void;
  onUpgrade?: () => void;
  onDelete?: (note: WallNote) => void;
  onGrab?: (note: WallNote, e: ReactPointerEvent<HTMLElement>) => void;
  onReport?: (note: WallNote) => void;
};

export function NoteCard({ note, viewer, plan, owner, editing, waiting, sealed, onReact, onShare, onReveal, onUpgrade, onDelete, onGrab, onReport }: Props) {
  const plus = plan === "plus";
  const anon = !note.from;
  const by = note.mine ? "You" : anon ? "Anonymous" : `@${note.from}`;

  return (
    <figure
      className={`pnote wall-note wall-note-${note.color} ${editing ? "is-editing no-drag" : ""} ${waiting ? "is-waiting" : ""} ${sealed ? "is-sealed" : ""}`}
      style={{ left: note.x, top: note.y, "--tilt": `${note.tilt}deg` } as CSSProperties}
      tabIndex={sealed ? -1 : 0}
      data-tap
      data-note={note.id}
      aria-label={sealed ? "A note waiting for the owner to extend their wall" : `Note from ${by}`}
      onPointerDown={editing ? (e) => onGrab?.(note, e) : undefined}
    >
      <blockquote>{sealed ? "Someone pinned a note here." : note.message}</blockquote>
      <figcaption>
        <span>— {sealed ? "Hidden" : by}</span>
        <time className="pnote-date">{pinnedOn(note.ago)}</time>
      </figcaption>

      {note.reaction && !sealed && (
        <span className="pnote-reaction" title={`@${owner} reacted`}>
          {note.reaction}
        </span>
      )}

      {waiting &&
        (viewer === "owner" ? (
          <button type="button" className="pnote-waiting is-owner" onClick={() => onUpgrade?.()}>
            Extend your wall to see this note
          </button>
        ) : (
          <span className="pnote-waiting">{note.mine ? `Waiting for @${owner} to extend` : `Past @${owner}'s border`}</span>
        ))}

      {editing && (
        <button type="button" className="pnote-delete" aria-label="Delete this note" onClick={() => onDelete?.(note)}>
          ×
        </button>
      )}

      {!editing && !sealed && (
        <div className="pnote-actions" role="toolbar" aria-label="Note actions">
          {viewer === "owner" && (
            <div className={`pnote-reacts ${plus ? "" : "is-locked"}`}>
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={note.reaction === r ? "is-on" : ""}
                  aria-label={`React ${r}`}
                  aria-pressed={note.reaction === r}
                  onClick={() => (plus ? onReact?.(note, note.reaction === r ? null : r) : onUpgrade?.())}
                >
                  {r}
                </button>
              ))}
              {!plus && (
                <button type="button" className="pnote-lock" onClick={onUpgrade}>
                  Wall+
                </button>
              )}
            </div>
          )}

          {viewer === "owner" && anon && (
            <div className="pnote-anon">
              <p>
                {note.hint ? (
                  plus ? (
                    <>
                      <span className="pnote-anon-label">Hint</span> “{note.hint}”
                    </>
                  ) : (
                    <button type="button" className="pnote-anon-hidden" onClick={onUpgrade}>
                      They left a hint · see it with Wall+
                    </button>
                  )
                ) : (
                  <span className="pnote-anon-label">No hint left</span>
                )}
              </p>
              <button type="button" className="pnote-btn is-reveal" onClick={() => onReveal?.(note)}>
                Who pinned this? <b>₱99</b>
              </button>
            </div>
          )}

          <div className="pnote-row">
            <button type="button" className="pnote-btn" onClick={() => onShare?.(note)}>
              <ShareIcon /> Share
            </button>
            {viewer === "visitor" && !note.mine && (
              <button type="button" className="pnote-btn is-quiet" onClick={() => onReport?.(note)}>
                Report
              </button>
            )}
          </div>
        </div>
      )}
    </figure>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" />
    </svg>
  );
}
