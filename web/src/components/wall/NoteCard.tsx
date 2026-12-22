"use client";

import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Avatar } from "./Avatar";
import { LockIcon } from "./LockIcon";
import { useFriendship } from "./friends";
import { dateOf, pinnedOn, REACTIONS, signedBy, who, type Friendship, type Plan, type WallNote } from "./sample";
import { TravelLink } from "./TravelLink";

/*
 * A note pinned on a wall. Its actions (react, share, who pinned it) stay out
 * of the way: they show on hover, or when you tap the note on a phone.
 *
 * The owner sees: reactions (Wall+), share as a story, and for anonymous
 * notes the sender's hint (Wall+) and Reveal (₱99 a note).
 * A visitor sees: the owner's reaction, share, and report.
 *
 * Signed with their account (not anonymous, not another name), the author's
 * name is underlined and links to their wall; hovering or tapping the note
 * shows who they are too, with their wall and a friend request.
 */

type Props = {
  note: WallNote;
  viewer: "owner" | "visitor";
  /** The wall owner's plan: Free locks reactions and hints. */
  plan: Plan;
  owner: string;
  /** Who's looking, if signed in: their own name isn't a link. */
  me?: string | null;
  /** Stepped away while another topic's notes are gathered. */
  away?: boolean;
  /** The owner's topics, to file the note under one (Wall+). */
  topics?: string[];
  onTopic?: (note: WallNote, topic: string | null) => void;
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

export function NoteCard({ note, viewer, plan, owner, me, away, topics, onTopic, editing, waiting, sealed, onReact, onShare, onReveal, onUpgrade, onDelete, onGrab, onReport }: Props) {
  const plus = plan === "plus";
  const anon = !note.from && !note.name;
  const by = note.mine ? "You" : signedBy(note);
  /** Signed with their account: the note shows who they are. */
  const author = !note.mine && !note.name && note.from && note.from !== me && !sealed ? note.from : null;

  return (
    <figure
      className={`pnote wall-note wall-note-${note.color} ${editing ? "is-editing no-drag" : ""} ${waiting ? "is-waiting" : ""} ${sealed ? "is-sealed" : ""} ${away ? "is-away" : ""}`}
      style={{ left: note.x, top: note.y, "--tilt": `${note.tilt}deg` } as CSSProperties}
      tabIndex={sealed || away ? -1 : 0}
      aria-hidden={away || undefined}
      data-tap
      data-note={note.id}
      aria-label={sealed ? "A note waiting for the owner to extend their wall" : `Note from ${by}`}
      onPointerDown={editing ? (e) => onGrab?.(note, e) : undefined}
    >
      <blockquote>{sealed ? "Someone pinned a note here." : note.message}</blockquote>
      <figcaption>
        {author ? (
          <span>
            —{" "}
            {/* Signed with an account: underlined, a link to their wall. */}
            <TravelLink href={`/w/${author}`} className="pnote-by">
              {by}
            </TravelLink>
          </span>
        ) : (
          <span>— {sealed ? "Hidden" : by}</span>
        )}
        <time className="pnote-date">{note.pinnedAt ? dateOf(note.pinnedAt) : pinnedOn(note.ago)}</time>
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
          {author && <Author username={author} name={note.fromName} photo={note.fromPhoto} signedIn={!!me} />}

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
                {note.hint || note.hasHint ? (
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

          {viewer === "owner" && topics && (
            <div className="pnote-row">
              {plus ? (
                <label className="pnote-topic">
                  <span className="sr-only">Topic</span>
                  <select value={note.topic ?? ""} onChange={(e) => onTopic?.(note, e.target.value || null)}>
                    <option value="">No topic</option>
                    {topics.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <button type="button" className="pnote-btn is-locked" onClick={onUpgrade}>
                  <LockIcon /> {note.topic ?? "Topic"} · Wall+
                </button>
              )}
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

/** Who pinned it, from their name: their wall, and a friend request. */
function Author({ username, name, photo, signedIn }: { username: string; name?: string; photo?: string; signedIn: boolean }) {
  const sample = name ? undefined : who(username);
  const person = sample ?? { name: name ?? `@${username}`, username, tint: "#e9e0cc" };
  const [friendship, setFriendship] = useFriendship(username);
  return (
    <div className="pnote-author">
      <div className="flex items-center gap-2">
        <Avatar person={person} photo={photo} size={30} />
        <p className="min-w-0 leading-tight">
          <b className="block truncate">{person.name}</b>
          <small className="opacity-70">@{username}</small>
        </p>
      </div>
      <div className="pnote-row">
        <TravelLink href={`/w/${username}`} className="pnote-btn">
          View wall →
        </TravelLink>
        {/* Friend requests aren't in the API yet: only the samples have the button. */}
        {signedIn && sample && <AddFriend state={friendship} onChange={setFriendship} />}
      </div>
    </div>
  );
}

function AddFriend({ state, onChange }: { state: Friendship; onChange: (s: Friendship) => void }) {
  if (state === "friends") return <span className="pnote-btn is-quiet">✓ Friends</span>;
  if (state === "sent")
    return (
      <button type="button" className="pnote-btn is-quiet" onClick={() => onChange("none")}>
        Requested · cancel
      </button>
    );
  if (state === "incoming")
    return (
      <button type="button" className="pnote-btn is-reveal" onClick={() => onChange("friends")}>
        Accept request
      </button>
    );
  return (
    <button type="button" className="pnote-btn is-reveal" onClick={() => onChange("sent")}>
      + Add friend
    </button>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 10V2M5 5l3-3 3 3M3 9v4h10V9" />
    </svg>
  );
}
