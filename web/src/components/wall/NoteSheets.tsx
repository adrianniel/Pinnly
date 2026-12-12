"use client";

import { useState } from "react";
import { Logo } from "../Logo";
import { Sheet } from "./Sheet";
import { FREE_DELETES, type Plan, type Side, type WallNote } from "./sample";

/*
 * What opens from a note or the menu: share a note as a story, reveal who
 * pinned it, delete it, report it, and get Wall+. Payments aren't open yet,
 * so buying ends on a "soon" note for now.
 */

const linkTo = (username: string) => (typeof window === "undefined" ? "" : `${window.location.origin}/w/${username}`);

/** A note as a story image: the note, the wall's link, and Pinnly, so whoever sees it can pin one too. */
export function ShareSheet({
  note,
  owner,
  plan,
  photo,
  onClose,
  onUpgrade,
  ownWall = true,
}: {
  note: WallNote;
  owner: string;
  plan: Plan;
  photo?: string | null;
  onClose: () => void;
  /** Free walls can preview the story on their photo; sharing it is Wall+. */
  onUpgrade?: () => void;
  ownWall?: boolean;
}) {
  const [onPhoto, setOnPhoto] = useState(false);
  const [done, setDone] = useState("");
  const link = linkTo(owner);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setDone("Link copied!");
    } catch {
      setDone("Couldn't copy. The link is " + link);
    }
  };
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "A note on my Pinnly wall", url: link });
      else await copy();
    } catch {
      /* closed */
    }
  };
  const plus = plan === "plus";
  /** Trying the photo background on a Free wall: shown, not shareable yet. */
  const tryingPlus = onPhoto && !plus;
  return (
    <Sheet title="Share this note" onClose={onClose} wide>
      <p className="join-label">Share as a story</p>
      <div className="share-layout mt-3">
        <div className={`story ${onPhoto ? "is-photo" : ""}`} style={onPhoto && photo ? { backgroundImage: `url(${photo})` } : undefined}>
          {onPhoto && !photo && (
            <span className="story-initial" aria-hidden>
              {owner.charAt(0).toUpperCase()}
            </span>
          )}
          {tryingPlus && <span className="story-preview">Wall+ preview</span>}
          <figure className={`story-note wall-note-${note.color}`}>
            <blockquote>{note.message}</blockquote>
            <figcaption>— {note.from ? `@${note.from}` : "Anonymous"}</figcaption>
          </figure>
          <div className="story-foot">
            <p>{ownWall ? "Pin a note on my wall" : `Pin a note on @${owner}'s wall`}</p>
            <p className="story-link">pinnly.app/w/{owner}</p>
            <Logo className="story-logo" />
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {ownWall && (
          <fieldset className="share-style">
            <legend className="join-label">Background</legend>
            <label>
              <input type="radio" name="bg" checked={!onPhoto} onChange={() => setOnPhoto(false)} /> Pinnly wall
            </label>
            <label>
              <input type="radio" name="bg" checked={onPhoto} onChange={() => setOnPhoto(true)} /> My photo
              {!plus && <span className="lock-chip">Wall+</span>}
            </label>
            {tryingPlus && <p className="text-sm text-ink-soft">This is how it looks on your photo. Sharing it comes with Wall+.</p>}
          </fieldset>
          )}
          {tryingPlus ? (
            <button type="button" className="join-submit" onClick={onUpgrade}>
              Get Wall+ to share this
            </button>
          ) : (
            <button type="button" className="join-submit" onClick={share}>
              Share
            </button>
          )}
          <button
            type="button"
            className="join-link self-start"
            onClick={() => (tryingPlus ? onUpgrade?.() : setDone("Saving images comes with the app. Soon!"))}
          >
            Save image
          </button>
          <button type="button" className="join-link self-start" onClick={copy}>
            Copy wall link
          </button>
          {done && (
            <p className="join-note" role="status">
              {done}
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** Reveal: ₱99 for one note, anonymous or not. */
export function RevealSheet({ note, onClose }: { note: WallNote; onClose: () => void }) {
  const [soon, setSoon] = useState(false);
  return (
    <Sheet title="Who pinned this?" onClose={onClose}>
      <p className="join-label">Reveal · add-on</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Who pinned this?</h2>
      <blockquote className="sheet-quote">“{note.message}”</blockquote>
      <ul className="sheet-list">
        <li>See their username</li>
        <li>Visit their wall and see their photo</li>
        <li>Add them as a friend</li>
      </ul>
      <p className="mt-2 text-sm text-ink-soft">They won&apos;t be told. Senders agree to this when they pin.</p>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="font-display text-3xl font-bold tracking-tight">₱99</span>
        <span className="text-sm text-ink-soft">this note, one-time</span>
      </p>
      <button type="button" className="join-submit mt-3 w-full" onClick={() => setSoon(true)}>
        Reveal for ₱99
      </button>
      {soon && (
        <p className="join-note mt-3" role="status">
          Payments open soon. Pako is still setting up the till!
        </p>
      )}
    </Sheet>
  );
}

/** Deleting a note: free walls have 5 deletes, Wall+ has no limit. */
export function DeleteSheet({ note, plan, used, onDelete, onUpgrade, onClose }: { note: WallNote; plan: Plan; used: number; onDelete: () => void; onUpgrade: () => void; onClose: () => void }) {
  const left = FREE_DELETES - used;
  const can = plan === "plus" || left > 0;
  return (
    <Sheet title="Delete this note?" onClose={onClose}>
      <h2 className="font-display text-2xl font-bold tracking-tight">Delete this note?</h2>
      <blockquote className="sheet-quote">“{note.message}”</blockquote>
      <p className="text-sm text-ink-soft">
        {plan === "plus"
          ? "Wall+ deletes as many as you like. This can't be undone."
          : can
            ? `Free walls can delete ${FREE_DELETES} notes. You have ${left} left. This can't be undone.`
            : `You've used all ${FREE_DELETES} deletes on your free wall. Wall+ deletes as many as you like.`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        {can ? (
          <button type="button" className="join-submit is-danger" onClick={onDelete}>
            Delete note
          </button>
        ) : (
          <button type="button" className="join-submit" onClick={onUpgrade}>
            Get Wall+
          </button>
        )}
        <button type="button" className="join-link" onClick={onClose}>
          Keep it
        </button>
      </div>
    </Sheet>
  );
}

export function ReportSheet({ onClose }: { onClose: () => void }) {
  const [sent, setSent] = useState(false);
  const reasons = ["It's hurtful or bullying", "It shares someone's private info", "It's spam", "Something else"];
  const [why, setWhy] = useState(reasons[0]);
  return (
    <Sheet title="Report this note" onClose={onClose}>
      <h2 className="font-display text-2xl font-bold tracking-tight">Report this note</h2>
      {sent ? (
        <p className="join-note mt-4" role="status">
          Thanks. We&apos;ll look at it soon.
        </p>
      ) : (
        <form
          className="join-form"
          onSubmit={(e) => {
            e.preventDefault();
            setSent(true);
          }}
        >
          {reasons.map((r) => (
            <label key={r} className="sheet-radio">
              <input type="radio" name="why" checked={why === r} onChange={() => setWhy(r)} /> {r}
            </label>
          ))}
          <button type="submit" className="join-submit self-start">
            Send report
          </button>
        </form>
      )}
    </Sheet>
  );
}

/** Wall+: pick the side to extend, ₱59 each, one-time. */
export function UpgradeSheet({ waiting, onClose }: { waiting: Partial<Record<Side, number>>; onClose: () => void }) {
  const [side, setSide] = useState<Side>("right");
  const [soon, setSoon] = useState(false);
  const sides: Side[] = ["top", "right", "bottom", "left"];
  return (
    <Sheet title="Wall+" onClose={onClose}>
      <p className="join-label">Wall+ · ₱59 one-time</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Extend your wall</h2>
      <p className="mt-1 text-sm text-ink-soft">Another 1,200 × 1,200 px on the side you pick, room for about 30 more notes. Every extension also unlocks:</p>
      <ul className="sheet-list">
        <li>Delete as many notes as you like</li>
        <li>React to notes</li>
        <li>See the hints anonymous senders leave</li>
        <li>Topics, and stories on your own photo</li>
      </ul>
      <p className="join-label mt-3">Which side?</p>
      <div className="side-pick" role="radiogroup" aria-label="Side to extend">
        <span className="side-pick-wall">Your wall</span>
        {sides.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} className={`is-${s}`} onClick={() => setSide(s)}>
            {s}
            {waiting[s] ? <em>{waiting[s]} waiting</em> : null}
          </button>
        ))}
      </div>
      <button type="button" className="join-submit mt-4 w-full" onClick={() => setSoon(true)}>
        Extend {side} · ₱59
      </button>
      {soon && (
        <p className="join-note mt-3" role="status">
          Payments open soon. Pako is still building the extra walls!
        </p>
      )}
    </Sheet>
  );
}
