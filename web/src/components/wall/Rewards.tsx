"use client";

import { useState } from "react";
import { inviteLink, inviteMessage } from "./invite";
import { useFriends } from "./friends";

/*
 * Rewards for bringing friends to Pinnly, once each: a free wall extension at
 * your first 20 friends, a free Reveal at your first 40. A friend counts once
 * they accept. The count is real; claiming isn't kept yet: it comes with paying.
 */

export type Reward = {
  /** Friends it takes. */
  at: number;
  title: string;
  /** For the menu's line: "… for a free extension". */
  short: string;
  what: string;
  /** Its paper and tilt, as a note on the wall. */
  paper: string;
  tilt: number;
};

export const REWARDS: Reward[] = [
  {
    at: 20,
    title: "1 free extension",
    short: "a free extension",
    what: "Another 1,200 × 1,200 px of wall, on the side you pick. Worth ₱49.",
    paper: "#f6e7a1",
    tilt: -1.2,
  },
  {
    at: 40,
    title: "1 free Reveal",
    short: "a free Reveal",
    what: "See who pinned one note, anonymous ones too. Worth ₱99.",
    paper: "#fbf8f1",
    tilt: 1,
  },
];

const GOAL = REWARDS[REWARDS.length - 1].at;

export function RewardsPanel({ username, onFind }: { username: string; onFind: () => void }) {
  const friends = useFriends().friends.length;
  const [claimed, setClaimed] = useState<number[]>([]);
  const next = REWARDS.find((r) => friends < r.at);

  return (
    <div className="menu-body">
      <div className="menu-card rewards-head">
        <p className="join-label">Your friends on Pinnly</p>
        <p className="rewards-count">
          <b>{friends}</b>
          <span>{next ? `${next.at - friends} more to ${next.short}` : "Both rewards unlocked"}</span>
        </p>
        {/* The track to 40, with a pin at each reward. */}
        <div className="rewards-track" role="progressbar" aria-valuemin={0} aria-valuemax={GOAL} aria-valuenow={Math.min(friends, GOAL)} aria-label="Friends toward rewards">
          <span className="rewards-fill" style={{ width: `${Math.min(100, (friends / GOAL) * 100)}%` }} />
          {REWARDS.map((r) => (
            <span key={r.at} className={`rewards-stop ${friends >= r.at ? "is-reached" : ""}`} style={{ left: `${(r.at / GOAL) * 100}%` }}>
              <i aria-hidden />
              <small>{r.at}</small>
            </span>
          ))}
        </div>
      </div>

      <ul className="rewards-list">
        {REWARDS.map((r) => {
          const reached = friends >= r.at;
          const got = claimed.includes(r.at);
          return (
            <li key={r.at} className={`reward ${reached ? "is-reached" : ""}`} style={{ background: r.paper, rotate: `${r.tilt}deg` }}>
              <span className="locked-pin" aria-hidden />
              <p className="join-label">Your first {r.at} friends</p>
              <p className="reward-title">{r.title}</p>
              <p className="text-sm text-ink-soft">{r.what}</p>
              {got ? (
                <p className="reward-state is-done">✓ Claimed</p>
              ) : reached ? (
                <button type="button" className="join-submit mt-2" onClick={() => setClaimed((c) => [...c, r.at])}>
                  Claim it
                </button>
              ) : (
                <p className="reward-state">
                  {friends} of {r.at} friends
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <Invite username={username} />

      <button type="button" className="join-link self-start" onClick={onFind}>
        Or find friends already on Pinnly →
      </button>
      <p className="text-xs text-ink-soft">Each reward is yours once, the first time you reach it. A friend counts once they accept your request, or you accept theirs.</p>
    </div>
  );
}

/** Invite friends: a short message with your link, ready to paste in any chat. */
function Invite({ username }: { username: string }) {
  const [copied, setCopied] = useState<"" | "message" | "link">("");
  const message = inviteMessage(username);
  const copy = async (what: "message" | "link") => {
    await navigator.clipboard.writeText(what === "message" ? message : inviteLink(username)).catch(() => undefined);
    setCopied(what);
    window.setTimeout(() => setCopied(""), 1800);
  };
  const share = async () => {
    try {
      await navigator.share({ text: message });
    } catch {
      // Closed, or no share sheet here: copying still works.
    }
  };
  return (
    <div className="menu-card invite">
      <p className="join-label">Invite friends</p>
      <p className="mt-1 font-display text-lg font-bold">Bring your friends to Pinnly</p>
      <p className="text-sm text-ink-soft">Copy this and send it in any chat. Their link opens straight on making a wall.</p>
      <p className="invite-message">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="join-submit invite-copy" onClick={() => copy("message")}>
          {copied === "message" ? "✓ Copied" : "Copy message"}
        </button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button type="button" className="pnote-btn invite-share" onClick={share}>
            Share…
          </button>
        )}
        <button type="button" className="join-link" onClick={() => copy("link")}>
          {copied === "link" ? "✓ Link copied" : "Copy link only"}
        </button>
      </div>
    </div>
  );
}
