"use client";

import { useState } from "react";
import { isRecord, local, readJSON } from "../storage";

/*
 * Feedback and suggestions, sent from inside Pinnly to the Pinnly team. Each
 * one is shaped the way the admin side will read it (who, what kind, where
 * from, when, and its status), so the backend can take it as it is. No server
 * yet: it's kept on this device, and the list shows what you've sent.
 */

export type FeedbackKind = "suggestion" | "problem" | "other";

export type Feedback = {
  id: string;
  kind: FeedbackKind;
  message: string;
  /** The page it was sent from, to help find a problem. */
  page: string;
  username: string;
  /** May the team write back about it? */
  reply: boolean;
  at: number;
  /** For the admin: new, read, planned, fixed, or closed. */
  status: "new" | "read" | "planned" | "fixed" | "closed";
};

const KEY = "pinnly:feedback";
const MAX = 1000;

const KINDS: [FeedbackKind, string, string][] = [
  ["suggestion", "Suggestion", "An idea to make Pinnly better"],
  ["problem", "Something's wrong", "A bug, or something that didn't work"],
  ["other", "Other", "Anything else on your mind"],
];

/** What was sent from this device; anything stored that isn't feedback is left out. */
const load = (): Feedback[] => {
  const v = readJSON(local, KEY);
  return Array.isArray(v) ? (v.filter((f) => isRecord(f) && typeof f.id === "string" && typeof f.message === "string") as Feedback[]) : [];
};

export function FeedbackPanel({ username }: { username: string }) {
  const [kind, setKind] = useState<FeedbackKind>("suggestion");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState(true);
  const [sent, setSent] = useState<Feedback[]>(() => (typeof window === "undefined" ? [] : load()));
  const [thanks, setThanks] = useState(false);

  const send = () => {
    const text = message.trim();
    if (!text) return;
    const item: Feedback = {
      id: crypto.randomUUID(),
      kind,
      message: text,
      page: window.location.pathname,
      username,
      reply,
      at: Date.now(),
      status: "new",
    };
    const list = [item, ...load()];
    local.set(KEY, JSON.stringify(list));
    setSent(list.filter((f) => f.username === username));
    setMessage("");
    setThanks(true);
  };

  const mine = sent.filter((f) => f.username === username);

  return (
    <div className="menu-body">
      {thanks ? (
        <div className="feedback-thanks" role="status">
          <span className="locked-pin" aria-hidden />
          <p className="font-display text-lg font-bold">Thank you! It&apos;s on its way.</p>
          <p className="text-sm text-ink-soft">The Pinnly team reads every one. {reply ? "If we need more, we'll message you here." : ""}</p>
          <button type="button" className="join-link mt-1 self-start" onClick={() => setThanks(false)}>
            Send another
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <p className="text-sm text-ink-soft">Tell us what to add, fix or change. It goes straight to the Pinnly team.</p>

          <fieldset className="feedback-kinds">
            <legend className="join-label">What is it?</legend>
            {KINDS.map(([k, label, hint]) => (
              <label key={k} className={`feedback-kind ${kind === k ? "is-on" : ""}`}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                <b>{label}</b>
                <small>{hint}</small>
              </label>
            ))}
          </fieldset>

          <label className="flex flex-col gap-1">
            <span className="join-label">{kind === "problem" ? "What happened?" : "Your message"}</span>
            <textarea
              className="menu-textarea"
              value={message}
              maxLength={MAX}
              rows={5}
              required
              placeholder={kind === "problem" ? "What you did, and what went wrong." : kind === "suggestion" ? "I wish Pinnly could…" : "Write anything."}
              onChange={(e) => setMessage(e.target.value)}
            />
            <small className="self-end text-xs text-ink-soft">
              {message.length} / {MAX}
            </small>
          </label>

          <label className="menu-choice">
            <input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} />
            <span>
              <b>You can reply to me</b>
              <small>We may message @{username} about it.</small>
            </span>
          </label>

          <button type="submit" className="join-submit" disabled={!message.trim()}>
            Send
          </button>
        </form>
      )}

      {mine.length > 0 && (
        <div>
          <p className="join-label">You&apos;ve sent</p>
          <ul className="feedback-sent">
            {mine.slice(0, 5).map((f) => (
              <li key={f.id}>
                <span className="feedback-tag">{KINDS.find(([k]) => k === f.kind)?.[1]}</span>
                <p className="line-clamp-2 text-sm">{f.message}</p>
                <small className="text-xs text-ink-soft">
                  {new Date(f.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {f.status === "new" ? "Sent" : f.status}
                </small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
