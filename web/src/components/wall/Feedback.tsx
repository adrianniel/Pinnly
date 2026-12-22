"use client";

import { useEffect, useState } from "react";
import { api } from "../api";

/*
 * Feedback and suggestions, sent from inside Pinnly to the Pinnly team, who
 * read them on the admin side. The list shows what you've sent, where each
 * stands, and the team's answer.
 */

export type FeedbackKind = "suggestion" | "problem" | "other";

export type Feedback = {
  id: string;
  kind: FeedbackKind;
  message: string;
  at: number;
  /** Where the team has it. */
  status: "new" | "read" | "planned" | "fixed" | "closed";
  /** The team's answer. */
  reply: string | null;
};

const MAX = 1000;

const KINDS: [FeedbackKind, string, string][] = [
  ["suggestion", "Suggestion", "An idea to make Pinnly better"],
  ["problem", "Something's wrong", "A bug, or something that didn't work"],
  ["other", "Other", "Anything else on your mind"],
];

const STANDS: Record<Feedback["status"], string> = { new: "Sent", read: "Read by the team", planned: "Planned", fixed: "Fixed", closed: "Closed" };

export function FeedbackPanel({ username }: { username: string }) {
  const [kind, setKind] = useState<FeedbackKind>("suggestion");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState(true);
  const [mine, setMine] = useState<Feedback[]>([]);
  const [thanks, setThanks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let live = true;
    api<{ sent: Feedback[] }>("/feedback").then((answer) => live && answer.ok && setMine(answer.sent));
    return () => {
      live = false;
    };
  }, []);

  const send = async () => {
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setProblem("");
    const answer = await api<{ sent: Feedback[] }>("/feedback", { kind, message: text, page: window.location.pathname, reply });
    setBusy(false);
    if (!answer.ok) return setProblem(answer.message);
    setMine(answer.sent);
    setMessage("");
    setThanks(true);
  };

  return (
    <div className="menu-body">
      {thanks ? (
        <div className="feedback-thanks" role="status">
          <span className="locked-pin" aria-hidden />
          <p className="font-display text-lg font-bold">Thank you! It&apos;s on its way.</p>
          <p className="text-sm text-ink-soft">The Pinnly team reads every one. {reply ? "If we write back, you'll see it here and in your email." : ""}</p>
          <button type="button" className="join-link mt-1 self-start" onClick={() => setThanks(false)}>
            Send another
          </button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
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
              <small>We may write to @{username} about it.</small>
            </span>
          </label>

          {problem && (
            <p className="join-note is-error" role="alert">
              {problem}
            </p>
          )}
          <button type="submit" className="join-submit" disabled={!message.trim() || busy}>
            {busy ? "Sending…" : "Send"}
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
                  {new Date(f.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {STANDS[f.status]}
                </small>
                {f.reply && (
                  <p className="feedback-reply">
                    <b>The Pinnly team</b>
                    {f.reply}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
