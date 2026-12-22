"use client";

import { Price } from "../site";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { api } from "../api";
import { Logo } from "../Logo";
import { Avatar } from "./Avatar";
import { FriendButton } from "./FriendButton";
import { tell } from "./Notice";
import { addedText, useFree, usePay } from "./pay";
import { Sheet } from "./Sheet";
import { TravelLink } from "./TravelLink";
import { download, fitsStory, photoStyle, storyImage, type StoryPhoto } from "./storyImage";
import { FREE_DELETES, signedBy, type Plan, type Side, type WallNote } from "./model";

/*
 * What opens from a note or the menu: share a note as a story, reveal who
 * pinned it, delete it, report it, and get Wall+. Buying leads to the
 * payment page and back (see pay.ts).
 */

const linkTo = (username: string) => (typeof window === "undefined" ? "" : `${window.location.origin}/w/${username}`);

/**
 * A note as a story image: the note, the wall's link, and Pinnly, so whoever
 * sees it can pin one too. Save image downloads it as a 1080 × 1920 PNG; on
 * your own wall it can sit on a photo, cropped to 9:16 where you drag it.
 */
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
  const [busy, setBusy] = useState(false);
  /** The photo behind the story, and where it's cropped. Your wall photo to start with. */
  const [pic, setPic] = useState<StoryPhoto | null>(null);
  /** On a photo, the note goes where you drag it (its centre, 0 to 1 of the story) at the size you pick. */
  const [noteAt, setNoteAt] = useState({ x: 0.5, y: 0.34, size: 1 });
  const noteRef = useRef<HTMLElement>(null);
  // Made bigger near an edge, the note moves back in.
  useEffect(() => {
    const story = storyRef.current;
    const el = noteRef.current;
    if (!onPhoto || !story || !el) return;
    const hw = el.offsetWidth / 2 / story.clientWidth;
    const hh = el.offsetHeight / 2 / story.clientHeight;
    const clamp = (v: number, h: number) => (h >= 0.5 ? 0.5 : Math.min(1 - h, Math.max(h, v)));
    setNoteAt((n) => (clamp(n.x, hw) === n.x && clamp(n.y, hh) === n.y ? n : { ...n, x: clamp(n.x, hw), y: clamp(n.y, hh) }));
  }, [noteAt.size, onPhoto]);
  const storyRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const picked = useRef<string | null>(null);
  const link = linkTo(owner);
  const plus = plan === "plus";
  /** Trying the photo background on a Free wall: shown, not shareable yet. */
  const tryingPlus = onPhoto && !plus;
  const usePic = onPhoto && pic ? pic : null;

  const takePhoto = (url: string) =>
    new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        setPic({ url, w: img.naturalWidth, h: img.naturalHeight, fx: 0.5, fy: 0.5, zoom: 1 });
        resolve();
      };
      img.onerror = reject;
      img.src = url;
    });

  // Your wall photo, to start with.
  useEffect(() => {
    if (photo) takePhoto(photo).catch(() => undefined);
  }, [photo]);
  // A photo picked from the device is let go when the sheet closes.
  useEffect(() => () => void (picked.current && URL.revokeObjectURL(picked.current)), []);

  const choose = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    if (picked.current) URL.revokeObjectURL(picked.current);
    picked.current = URL.createObjectURL(file);
    setOnPhoto(true);
    setDone("");
    await takePhoto(picked.current).catch(() => setDone("That photo couldn't be opened. Try another."));
  };

  /** Drag the photo in the preview to choose what shows. */
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const story = storyRef.current;
    if (!usePic || !story || e.button !== 0) return;
    const p = usePic;
    const boxW = story.clientWidth;
    const boxH = story.clientHeight;
    const s = Math.max(boxW / p.w, boxH / p.h) * p.zoom;
    const spareX = p.w * s - boxW;
    const spareY = p.h * s - boxH;
    const from = { x: e.clientX, y: e.clientY, fx: p.fx, fy: p.fy };
    story.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      setPic((q) =>
        q && {
          ...q,
          fx: spareX > 0 ? clamp(from.fx - (ev.clientX - from.x) / spareX) : 0.5,
          fy: spareY > 0 ? clamp(from.fy - (ev.clientY - from.y) / spareY) : 0.5,
        },
      );
    };
    const up = () => {
      story.removeEventListener("pointermove", move);
      story.removeEventListener("pointerup", up);
      story.removeEventListener("pointercancel", up);
    };
    story.addEventListener("pointermove", move);
    story.addEventListener("pointerup", up);
    story.addEventListener("pointercancel", up);
  };

  /** Drag the note over the photo, keeping it inside the story. */
  const dragNote = (e: ReactPointerEvent<HTMLElement>) => {
    const story = storyRef.current;
    const el = e.currentTarget;
    if (!story || e.button !== 0) return;
    e.stopPropagation();
    const boxW = story.clientWidth;
    const boxH = story.clientHeight;
    const from = { x: e.clientX, y: e.clientY, nx: noteAt.x, ny: noteAt.y };
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const hw = el.offsetWidth / 2 / boxW;
      const hh = el.offsetHeight / 2 / boxH;
      const clamp = (v: number, h: number) => (h >= 0.5 ? 0.5 : Math.min(1 - h, Math.max(h, v)));
      setNoteAt((n) => ({ ...n, x: clamp(from.nx + (ev.clientX - from.x) / boxW, hw), y: clamp(from.ny + (ev.clientY - from.y) / boxH, hh) }));
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const image = async () => {
    const story = storyRef.current;
    if (!story) throw new Error("No story");
    return storyImage(story, usePic);
  };
  const fileName = `pinnly-${owner}-note.png`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setDone("Link copied!");
    } catch {
      setDone("Couldn't copy. The link is " + link);
    }
  };
  /** The story image and the link where the device can share files; the link alone where it can't. */
  const share = async () => {
    setBusy(true);
    try {
      const file = new File([await image()], fileName, { type: "image/png" });
      const text = `Pin a note on ${ownWall ? "my" : `@${owner}'s`} wall: ${link}`;
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
      else if (navigator.share) await navigator.share({ title: "A note on Pinnly", text, url: link });
      else await copy();
    } catch {
      /* closed */
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      download(await image(), fileName);
      setDone("Saved! Look in your downloads.");
    } catch {
      setDone("Couldn't make the image. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const fits = usePic ? fitsStory(usePic.w, usePic.h) : true;
  return (
    <Sheet title="Share this note" onClose={onClose} wide>
      <p className="join-label">Share as a story</p>
      <div className="share-layout mt-3">
        <div
          ref={storyRef}
          className={`story ${onPhoto ? "is-photo" : ""} ${usePic && !fits ? "is-croppable" : ""}`}
          style={usePic ? photoStyle(usePic, 220, (220 * 16) / 9) : undefined}
          onPointerDown={usePic && !fits ? drag : undefined}
        >
          {onPhoto && !usePic && (
            <span className="story-initial" aria-hidden>
              {owner.charAt(0).toUpperCase()}
            </span>
          )}
          {tryingPlus && (
            <span className="story-preview" data-export="skip">
              Wall+ preview
            </span>
          )}
          {/* The bottom darkens, on the wall as on a photo, so Pinnly and the link read in cream. */}
          <span className="story-vignette" aria-hidden />
          <figure
            ref={noteRef}
            className={`story-note wall-note-${note.color}`}
            style={onPhoto ? ({ left: `${noteAt.x * 100}%`, top: `${noteAt.y * 100}%`, "--note-size": noteAt.size } as CSSProperties) : undefined}
            onPointerDown={onPhoto ? dragNote : undefined}
          >
            <blockquote>{note.message}</blockquote>
            <figcaption>— {signedBy(note)}</figcaption>
          </figure>
          <div className="story-foot">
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
                <input type="radio" name="bg" checked={onPhoto} onChange={() => setOnPhoto(true)} /> A photo
                {!plus && <span className="lock-chip">Wall+</span>}
              </label>
              {onPhoto && (
                <div className="share-photo">
                  <button type="button" className="pill" onClick={() => fileRef.current?.click()}>
                    {usePic ? "Choose another photo" : "Choose a photo"}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => choose(e.target.files?.[0])} />
                  {!usePic ? (
                    <p className="share-photo-note">Best with a 9:16 photo, like 1080 × 1920, so it fills the story.</p>
                  ) : fits ? (
                    <p className="share-photo-note">This photo is 9:16. It fills the story as it is.</p>
                  ) : (
                    <>
                      <p className="share-photo-note is-crop">
                        <b>This photo isn&apos;t 9:16,</b> so part of it is cut off. Drag it in the preview to choose what shows.
                      </p>
                      <label className="share-zoom">
                        <span>Zoom</span>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          step={0.01}
                          value={usePic.zoom}
                          onChange={(e) => setPic((q) => q && { ...q, zoom: +e.target.value })}
                          aria-label="Zoom the photo"
                        />
                      </label>
                    </>
                  )}
                  <p className="share-photo-note">Drag the note to move it.</p>
                  <label className="share-zoom">
                    <span>Note size</span>
                    <input
                      type="range"
                      min={0.6}
                      max={1.55}
                      step={0.01}
                      value={noteAt.size}
                      onChange={(e) => setNoteAt((n) => ({ ...n, size: +e.target.value }))}
                      aria-label="Size of the note"
                    />
                  </label>
                  {tryingPlus && <p className="text-sm text-ink-soft">Sharing it on a photo comes with Wall+.</p>}
                </div>
              )}
            </fieldset>
          )}
          {tryingPlus ? (
            <button type="button" className="join-submit" onClick={onUpgrade}>
              Get Wall+ to share this
            </button>
          ) : (
            <button type="button" className="join-submit" onClick={share} disabled={busy}>
              Share
            </button>
          )}
          <button type="button" className="join-link self-start" disabled={busy} onClick={() => (tryingPlus ? onUpgrade?.() : save())}>
            {busy ? "Making the image…" : "Save image"}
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

/** Reveal: paid for one note that doesn't say whose it is; then, who pinned it. */
export function RevealSheet({ note, onClose }: { note: WallNote; onClose: () => void }) {
  const { busy, error, buy, claim } = usePay();
  const free = useFree().reveal;
  if (note.revealed) return <Revealed note={note} who={note.revealed} onClose={onClose} />;
  const want = { what: "reveal", note: note.id } as const;
  return (
    <Sheet title="Who pinned this?" onClose={onClose}>
      <p className="join-label">Reveal · add-on</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Who pinned this?</h2>
      <blockquote className="sheet-quote">“{note.message}”</blockquote>
      <ul className="sheet-list">
        <li>See their name and username</li>
        <li>Visit their wall</li>
        <li>Add them as a friend</li>
      </ul>
      <p className="mt-2 text-sm text-ink-soft">They won&apos;t be told. Senders agree to this when they pin. If their wall is friends only, you&apos;ll see it once they accept you.</p>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="font-display text-3xl font-bold tracking-tight">{free ? "Free" : <Price of="reveal" />}</span>
        <span className="text-sm text-ink-soft">{free ? "your reward for bringing friends, once" : "this note, one-time"}</span>
      </p>
      <button type="button" className="join-submit mt-3 w-full" disabled={busy} onClick={() => void (free ? claim(want) : buy(want))}>
        {free ? busy ? "Revealing…" : "Use my free Reveal" : busy ? "Opening the payment page…" : <>Reveal for <Price of="reveal" /></>}
      </button>
      <PayNote error={error} free={free} />
    </Sheet>
  );
}

function Revealed({ note, who, onClose }: { note: WallNote; who: NonNullable<WallNote["revealed"]>; onClose: () => void }) {
  const person = who.username ? { name: who.name, username: who.username, photo: who.photo } : null;
  return (
    <Sheet title="Who pinned this" onClose={onClose}>
      <p className="join-label">Revealed</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">{person ? `${who.name} pinned this` : "They've left Pinnly"}</h2>
      <blockquote className="sheet-quote">“{note.message}”</blockquote>
      {person ? (
        <>
          <div className="mt-3 flex items-center gap-3">
            <Avatar person={person} size={48} />
            <p className="min-w-0 leading-tight">
              <b className="block truncate">{who.name}</b>
              <small className="text-ink-soft">@{who.username}</small>
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <TravelLink href={`/w/${who.username}`} className="join-submit">
              Visit their wall
            </TravelLink>
            <FriendButton person={person} on="wall" />
          </div>
          <p className="mt-3 text-sm text-ink-soft">Only you can see this. They weren&apos;t told.</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">They deleted their account since, so their name is gone.</p>
      )}
    </Sheet>
  );
}

/** Under a button to pay: what went wrong, or where it leads. */
function PayNote({ error, free }: { error: string; free: boolean }) {
  if (error)
    return (
      <p className="join-note is-error mt-3" role="alert">
        {error}
      </p>
    );
  return free ? null : <p className="mt-2 text-center text-xs text-ink-soft">You pay with QR Ph, GCash or Maya on SikatPay&apos;s page. Your app will show PMP BONGGOT TECH as the receiver.</p>;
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

const REASONS = [
  ["hurtful", "It's hurtful or bullying"],
  ["private", "It shares someone's private info"],
  ["spam", "It's spam"],
  ["other", "Something else"],
] as const;

/** Report a note to the Pinnly team: from someone's wall, or your own. It takes an account. */
export function ReportSheet({ note, owner, signedIn, onClose }: { note: WallNote; owner: string; signedIn: boolean; onClose: () => void }) {
  const [why, setWhy] = useState<(typeof REASONS)[number][0]>("hurtful");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState("");
  const other = why === "other";

  const send = async () => {
    if (state !== "writing") return;
    setState("sending");
    setError("");
    const answer = await api(`/walls/${owner}/notes/${note.id}/report`, { reason: why, details });
    setState(answer.ok ? "sent" : "writing");
    if (!answer.ok) setError(answer.message);
  };

  return (
    <Sheet title="Report this note" onClose={onClose}>
      <h2 className="font-display text-2xl font-bold tracking-tight">Report this note</h2>
      {state === "sent" ? (
        <p className="join-note mt-4" role="status">
          Thanks. We&apos;ll look at it soon.
        </p>
      ) : !signedIn ? (
        <>
          <p className="mt-1 text-sm text-ink-soft">Log in or make a wall first, so our team knows who a report comes from.</p>
          <Link href="/#join" className="join-submit mt-4 inline-block">
            Log in to report
          </Link>
        </>
      ) : (
        <form
          className="join-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <p className="text-sm text-ink-soft">Only the Pinnly team sees this. We won&apos;t tell anyone you sent it.</p>
          {REASONS.map(([key, label]) => (
            <label key={key} className="sheet-radio">
              <input type="radio" name="why" checked={why === key} onChange={() => setWhy(key)} /> {label}
            </label>
          ))}
          <label className="flex flex-col gap-1">
            <span className="join-label">{other ? "What's wrong with it?" : "Anything to add? (optional)"}</span>
            <textarea className="menu-textarea" value={details} maxLength={500} rows={3} required={other} onChange={(e) => setDetails(e.target.value)} />
          </label>
          {error && (
            <p className="join-note is-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="join-submit self-start" disabled={state === "sending" || (other && !details.trim())}>
            {state === "sending" ? "Sending…" : "Send report"}
          </button>
        </form>
      )}
    </Sheet>
  );
}

/** Wall+: pick the side to extend, paid for each, one-time. */
export function UpgradeSheet({ waiting, from = "right", onClose }: { waiting: Partial<Record<Side, number>>; from?: Side; onClose: () => void }) {
  const [side, setSide] = useState<Side>(from);
  const { busy, error, buy, claim } = usePay();
  const free = useFree().extension;
  const sides: Side[] = ["top", "right", "bottom", "left"];
  const get = async () => {
    if (!free) return buy({ what: "extension", side });
    if (!(await claim({ what: "extension", side }))) return;
    onClose();
    tell(addedText(side), true);
  };
  return (
    <Sheet title="Wall+" onClose={onClose}>
      <p className="join-label">Wall+ · {free ? "free, your reward for bringing friends" : <><Price of="extension" /> one-time</>}</p>
      <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">Extend your wall</h2>
      <p className="mt-1 text-sm text-ink-soft">Another 1,200 × 1,200 px on the side you pick, room for many more notes. Every extension also unlocks:</p>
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
      <button type="button" className="join-submit mt-4 w-full" disabled={busy} onClick={() => void get()}>
        {free ? busy ? "Adding it…" : `Add it ${side === "top" || side === "bottom" ? "at" : "on"} the ${side}, free` : busy ? "Opening the payment page…" : <>Extend {side} · <Price of="extension" /></>}
      </button>
      <PayNote error={error} free={free} />
    </Sheet>
  );
}
