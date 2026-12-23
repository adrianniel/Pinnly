"use client";

import { api, type ApiUser } from "../api";
import { peso, Price } from "../site";
import { isReserved } from "../admin/session";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { deleteAccount, loadPhotoSource, type PhotoSource } from "../newWall";
import { changeUsername } from "./account";
import { tell } from "./Notice";
import { cut, PhotoField, sourceOf, type Frame } from "../PhotoField";
import type { MenuProps } from "./Menu";
import { Avatar } from "./Avatar";
import { acceptFriend, removeFriend, useFriends } from "./friends";
import { agoText, dateOf, DEFAULT_TOPICS, FREE_DELETES, sizeText, type Person, type PinnedByMe } from "./model";
import { LockIcon } from "./LockIcon";
import type { ReactNode } from "react";
import type { Payment } from "./pay";
import { TravelLink } from "./TravelLink";

/* The menu's pages. */

type PanelProps = Omit<MenuProps, "onClose">;

export function ProfilePanel({ me, photo, account, setAccount, onPhoto, onPlans }: PanelProps & { onPlans: () => void }) {
  const [name, setName] = useState(me.name);
  const [bio, setBio] = useState(account.bio);
  /** The photo as framed in the box, if there is one to frame. */
  const frame = useRef<Frame | null>(null);
  /** What your photo was cut from, so it opens framed as you left it. */
  const [source, setSource] = useState<PhotoSource | null>(null);
  useEffect(() => {
    if (me.photo) loadPhotoSource(me.username, me.photo).then(setSource, () => undefined);
  }, [me.photo, me.username]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Bumped once a photo is saved: the field closes, showing it as your photo now. */
  const [picKey, setPicKey] = useState(0);
  const onFrame = useCallback((f: Frame | null) => (frame.current = f), []);
  const plus = account.plan === "plus";
  return (
    <form
      className="menu-body"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        // What didn't go through is told on the wall (see Notice).
        let ok = await setAccount({ bio: bio.trim(), name: name.trim() });
        // Cut at full quality, as when you set up your wall.
        const f = frame.current;
        const blob = f ? await cut(f) : null;
        if (f && blob) {
          const kept = await onPhoto(blob, sourceOf(f));
          if (kept) {
            frame.current = null;
            setPicKey((k) => k + 1);
          }
          ok &&= kept;
        }
        setBusy(false);
        setSaved(ok);
      }}
      onChange={() => setSaved(false)}
    >
      <PhotoField key={picKey} label="Profile photo" current={photo} source={source} onFrame={onFrame} onAdjust={() => setSaved(false)} />

      <label className="join-field">
        <span className="join-label">Name</span>
        <span className="join-input">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required pattern=".*\S.*" />
        </span>
      </label>

      <label className="join-field">
        <span className="join-label">Bio</span>
        <textarea className="menu-textarea" value={bio} maxLength={160} rows={3} placeholder="A line about you, under your photo." onChange={(e) => setBio(e.target.value)} />
        <span className="join-hint self-end">{bio.length}/160</span>
      </label>

      <div className="menu-card">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="join-label">Your plan</p>
            <p className="mt-1 font-display text-lg font-bold">{plus ? "Wall+" : "Free"}</p>
          </div>
          <em className={`plan-chip is-${account.plan}`}>{plus ? "Wall+" : "Free"}</em>
        </div>
        <button type="button" className="join-link mt-2" onClick={onPlans}>
          {plus ? "See your extensions" : "See what Wall+ adds"}
        </button>
      </div>

      <fieldset className="menu-card">
        <legend className="join-label">Who can see your wall</legend>
        <label className="menu-choice">
          <input type="radio" name="who" checked={!account.private} onChange={() => setAccount({ private: false })} />
          <span>
            <b>Everyone</b>
            <small>Anyone with your link can look and pin a note.</small>
          </span>
        </label>
        <label className="menu-choice">
          <input type="radio" name="who" checked={account.private} onChange={() => setAccount({ private: true })} />
          <span>
            <b>Friends only</b>
            <small>Only your friends can see your wall, and only they can pin.</small>
          </span>
        </label>
      </fieldset>

      <button type="submit" className="join-submit self-start" disabled={busy}>
        {busy ? "Saving…" : saved ? "Saved!" : "Save profile"}
      </button>
    </form>
  );
}

/** Topics: the built-in five, any you add, and a way to see one at a time (Wall+). */
export function TopicsPanel({ account, setAccount, topicCounts = {}, onUpgrade, onView }: PanelProps & { onView: (topic: string) => void }) {
  const plus = account.plan === "plus";
  const [name, setName] = useState("");
  const clean = name.trim().replace(/\s+/g, " ");
  const taken = account.topics.some((t) => t.toLowerCase() === clean.toLowerCase());
  const full = account.topics.length >= 12;
  const body = (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-soft">People pick a topic when they pin a note for you. Tap one to see only its notes on your wall.</p>
      <ul className="topic-list">
        {account.topics.map((t) => {
          const built = DEFAULT_TOPICS.includes(t);
          const n = topicCounts[t] ?? 0;
          return (
            <li key={t} className="topic-row">
              <button type="button" className="topic-view" onClick={() => onView(t)} disabled={!n}>
                <span className="topic-dot" aria-hidden />
                <b>{t}</b>
                <small>
                  {n} note{n === 1 ? "" : "s"}
                </small>
              </button>
              {built ? (
                <span className="tag">Built in</span>
              ) : (
                <button type="button" className="topic-remove" aria-label={`Remove ${t}`} onClick={() => setAccount({ topics: account.topics.filter((x) => x !== t) })}>
                  ×
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <form
        className="topic-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!clean || taken || full) return;
          setAccount({ topics: [...account.topics, clean] });
          setName("");
        }}
      >
        <span className="join-input flex-1">
          <input value={name} maxLength={20} placeholder="A new topic, like Inside jokes" aria-label="New topic" onChange={(e) => setName(e.target.value)} />
        </span>
        <button type="submit" className="pill" disabled={!clean || taken || full}>
          Add
        </button>
      </form>
      <p className={`join-hint ${taken ? "is-bad" : ""}`}>{taken ? "You have that topic already." : full ? "That's 12, the most a wall can have." : "Up to 12 topics, 20 letters each."}</p>
    </div>
  );
  return (
    <div className="menu-body">
      {plus ? (
        body
      ) : (
        <Locked title="Topics come with Wall+" onUpgrade={onUpgrade}>
          {body}
        </Locked>
      )}
    </div>
  );
}

/**
 * A Wall+ page on a free wall: all of it shows, as it would be, but it can't be
 * used; a note over it says how to unlock it.
 */
export function Locked({ title, children, onUpgrade }: { title: string; children: ReactNode; onUpgrade: () => void }) {
  return (
    <div className="locked">
      <div className="locked-note">
        <span className="locked-pin" aria-hidden />
        <p className="locked-title">
          <LockIcon /> {title}
        </p>
        <p className="text-sm text-ink-soft">See it all here first. Unlock it with Wall+, <Price of="extension" /> one-time.</p>
        <button type="button" className="join-submit mt-2 self-start" onClick={onUpgrade}>
          Unlock with Wall+
        </button>
      </div>
      <div className="locked-body" inert>
        {children}
      </div>
    </div>
  );
}

export function PinnedPanel({ pinned }: { pinned: PinnedByMe[] | null }) {
  return (
    <div className="menu-body">
      <p className="text-sm text-ink-soft">Notes you pinned on other walls. Only you see this list, anonymous ones too.</p>
      {pinned?.length === 0 && <p className="text-sm text-ink-soft">None yet. Visit a friend&apos;s wall and pin one.</p>}
      <ul className="flex flex-col gap-3">
        {pinned?.map((n) => (
          <li key={n.id} className={`mini-note wall-note-${n.color}`}>
            <p className="mini-note-msg">{n.message}</p>
            <p className="mini-note-meta">
              On <b>@{n.wall}</b>&apos;s wall · {agoText(n.ago)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {n.anonymous && <span className="tag">Sent anonymously</span>}
              {n.held && <span className="tag is-ember">Waiting for the team to check it</span>}
              {n.waiting && <span className="tag is-ember">Waiting past their border</span>}
              <TravelLink href={n.held ? `/w/${n.wall}` : `/w/${n.wall}?note=${n.id}`} className="mini-note-view">
                {n.held ? "Their wall →" : "View →"}
              </TravelLink>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FriendsPanel({ onFind }: { onFind: () => void }) {
  const [tab, setTab] = useState<"friends" | "requests" | "sent">("friends");
  const { me, friends, incoming, sent } = useFriends();
  const [sure, setSure] = useState<string | null>(null);
  return (
    <div className="menu-body">
      <div className="join-tabs is-three" role="tablist">
        {(
          [
            ["friends", `Friends · ${friends.length}`],
            ["requests", `Requests · ${incoming.length}`],
            ["sent", `Sent · ${sent.length}`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className="join-tab" onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      <ul className="people">
        {tab === "friends" &&
          friends.map((p) => (
            <Row key={p.username} p={p}>
              {sure === p.username ? (
                <>
                  <button type="button" className="pill is-danger" onClick={() => removeFriend(p.username)}>
                    Unfriend
                  </button>
                  <button type="button" className="join-link" onClick={() => setSure(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <TravelLink href={`/w/${p.username}`} className="pill">
                    Visit wall
                  </TravelLink>
                  <button type="button" className="pill is-quiet" aria-label={`More for @${p.username}`} onClick={() => setSure(p.username)}>
                    ⋯
                  </button>
                </>
              )}
            </Row>
          ))}
        {tab === "requests" &&
          incoming.map((p) => (
            <Row key={p.username} p={p} sub="wants to be friends">
              <button
                type="button"
                className="pill is-ember"
                onClick={() => acceptFriend(p)}
              >
                Accept
              </button>
              <button type="button" className="pill is-quiet" onClick={() => removeFriend(p.username)}>
                Decline
              </button>
            </Row>
          ))}
        {tab === "sent" &&
          sent.map((p) => (
            <Row key={p.username} p={p} sub="request sent">
              <button type="button" className="pill is-quiet" onClick={() => removeFriend(p.username)}>
                Cancel
              </button>
            </Row>
          ))}
      </ul>
      {me && ((tab === "friends" && !friends.length) || (tab === "requests" && !incoming.length) || (tab === "sent" && !sent.length)) && (
        <p className="text-sm text-ink-soft">Nothing here right now.</p>
      )}

      <button type="button" className="join-link self-start" onClick={onFind}>
        Find friends by username
      </button>
    </div>
  );
}

function Row({ p, sub, children }: { p: Person; sub?: string; children: React.ReactNode }) {
  return (
    <li className="person">
      <Avatar person={p} size={40} />
      <span className="person-text">
        <b>{p.name}</b>
        <small>
          @{p.username}
          {sub ? ` · ${sub}` : ""}
        </small>
      </span>
      <span className="person-actions">{children}</span>
    </li>
  );
}

export function PlanPanel({ account, noteCount, onUpgrade }: PanelProps) {
  const plus = account.plan === "plus";
  const count = account.extensions.length;
  return (
    <div className="menu-body">
      <div className="menu-card">
        <div className="flex items-center justify-between">
          <p className="font-display text-xl font-bold">{plus ? "Wall+" : "Free"}</p>
          <em className={`plan-chip is-${account.plan}`}>{plus ? `${count} extension${count === 1 ? "" : "s"}` : "₱0"}</em>
        </div>
        <p className="meter flex justify-between text-sm">
          <span>Notes</span>
          <span className="text-ink-soft">
            {noteCount} pinned · no limit
          </span>
        </p>
        <p className="mt-1 text-xs text-ink-soft">As many as fit on your wall, close together but never overlapping.</p>
        {plus ? <p className="mt-2 text-sm text-ink-soft">Deletes: no limit</p> : <Meter label="Deletes" used={account.deletesUsed} of={FREE_DELETES} />}
        <p className="mt-2 text-sm text-ink-soft">Wall: {sizeText(account.extensions)}</p>
      </div>

      <div className="menu-card is-plus">
        <p className="join-label">Wall+ · <Price of="extension" /> one-time, per extension</p>
        <p className="mt-1 font-display text-lg font-bold">Extend your wall</p>
        <ul className="sheet-list">
          <li>Another 1,200 × 1,200 px, on the side you pick</li>
          <li>Delete as many notes as you like</li>
          <li>React to notes, and see anonymous hints</li>
          <li>Topics, and stories on your own photo</li>
        </ul>
        <button type="button" className="join-submit mt-3" onClick={onUpgrade}>
          {plus ? "Add another extension" : "Extend my wall"}
        </button>
      </div>

      <div className="menu-card">
        <p className="join-label">Reveal · <Price of="reveal" /> per note</p>
        <p className="mt-1 text-sm">Find out who pinned a note, anonymous ones too. Open a note on your wall and tap “Who pinned this?”.</p>
      </div>

      <div>
        <p className="join-label">Purchases</p>
        <Purchases />
      </div>
    </div>
  );
}

/** What you paid for, and the free ones from friends. */
function Purchases() {
  const [list, setList] = useState<Payment[] | string | null>(null);
  useEffect(() => {
    let live = true;
    api<{ payments: Payment[] }>("/pay").then((a) => live && setList(a.ok ? a.payments : a.message));
    return () => {
      live = false;
    };
  }, []);
  if (!list || typeof list === "string" || !list.length) return <p className="mt-1 text-sm text-ink-soft">{typeof list === "string" ? list : list ? "None yet." : "Loading…"}</p>;
  return (
    <ul className="mt-1 text-sm">
      {list.map((p) => (
        <li key={p.id} className="flex items-baseline justify-between gap-3 border-b border-ink/10 py-2">
          <span>
            {p.what === "reveal" ? "Reveal" : `Extension, ${p.side}`}
            <small className="block text-ink-soft">
              {dateOf(p.at)}
              {p.status === "refunded" ? " · money sent back" : p.given ? "" : " · couldn't be added; the team will send your money back"}
            </small>
          </span>
          <b className={p.status === "refunded" ? "line-through opacity-60" : ""}>{p.amount ? peso(p.amount) : "Free"}</b>
        </li>
      ))}
    </ul>
  );
}

function Meter({ label, used, of }: { label: string; used: number; of: number }) {
  return (
    <div className="meter">
      <p className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-ink-soft">
          {used} of {of}
        </span>
      </p>
      <span className="meter-bar" aria-hidden>
        <span style={{ width: `${Math.min(100, (used / of) * 100)}%` }} />
      </span>
    </div>
  );
}

export function SettingsPanel({ me, account, setAccount }: PanelProps) {
  return (
    <div className="menu-body">
      <UsernameCard key={me.username} username={me.username} />
      <PasswordCard />

      <label className="menu-toggle">
        <input type="checkbox" checked={account.closed} onChange={(e) => setAccount({ closed: e.target.checked })} />
        <span>
          <b>Close my wall</b>
          <small>People can still see it, but no one can pin new notes. Open it again any time.</small>
        </span>
      </label>

      <DeleteCard username={me.username} />
    </div>
  );
}

function UsernameCard({ username: now }: { username: string }) {
  const [username, setUsername] = useState(now);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const clean = username.trim().replace(/^@/, "").toLowerCase();
  const wrong = isReserved(clean) ? "Someone has that one." : !/^[a-z0-9._]{3,20}$/.test(clean) ? "3 to 20 letters, numbers, dots or underscores." : problem;
  return (
    <form
      className="menu-card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || wrong || clean === now) return;
        setBusy(true);
        const answer = await changeUsername(clean);
        // Changed: this card starts over with the new one.
        if (answer.ok) return tell(`You're @${answer.user.username} now.`, true);
        setBusy(false);
        setProblem(answer.message);
      }}
    >
      <p className="join-label">Username</p>
      <span className="join-input mt-1">
        <span>@</span>
        <input
          value={username}
          maxLength={20}
          aria-label="Username"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            setUsername(e.target.value);
            setProblem("");
          }}
        />
      </span>
      <p className={`join-hint mt-1 ${wrong ? "is-bad" : ""}`} role={wrong ? "alert" : undefined}>
        {wrong || (clean === now ? `Your link is pinnly.app/w/${now}` : `Your link becomes pinnly.app/w/${clean}. The old one still leads to you for 14 days, and until then you can't pick another.`)}
      </p>
      <button type="submit" className="pill mt-2" disabled={busy || !!wrong || clean === now}>
        {busy ? "Changing…" : "Change username"}
      </button>
    </form>
  );
}

function PasswordCard() {
  const [step, setStep] = useState<"idle" | "code" | "done">("idle");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const send = async () => {
    setBusy(true);
    setProblem("");
    const who = await api<{ user: ApiUser | null }>("/auth/me");
    const to = who.ok ? who.user?.email : undefined;
    const sent = to ? await api("/auth/password/forgot", { email: to }) : null;
    setBusy(false);
    if (!who.ok || !to || !sent?.ok) return setProblem(!who.ok ? who.message : sent && !sent.ok ? sent.message : "Log in first.");
    setEmail(to);
    setCode("");
    setStep("code");
  };

  return (
    <div className="menu-card">
      <p className="join-label">Password</p>
      {step === "code" ? (
        <form
          className="mt-1 flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || code.length !== 6 || next.length < 8) return;
            setBusy(true);
            setProblem("");
            const answer = await api("/auth/password/reset", { email, code, password: next });
            setBusy(false);
            if (!answer.ok) return setProblem(answer.message);
            setNext("");
            setStep("done");
          }}
        >
          <p className="text-sm text-ink-soft">
            We sent a code to <b className="break-all">{email}</b>. It works for 10 minutes.
          </p>
          <span className="join-input">
            <input className="join-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="6-digit code" />
          </span>
          <span className="join-input">
            <input type="password" placeholder="New password, 8 or more" maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} aria-label="New password" autoComplete="new-password" />
          </span>
          <div className="flex items-center gap-3">
            <button type="submit" className="pill" disabled={busy || code.length !== 6 || next.length < 8}>
              Change password
            </button>
            <button type="button" className="join-link" disabled={busy} onClick={send}>
              Send another code
            </button>
          </div>
        </form>
      ) : (
        <>
          {step === "done" ? (
            <p className="join-note mt-2">Password changed. Your other devices are logged out.</p>
          ) : (
            <p className="mt-1 text-sm text-ink-soft">To change it, we&apos;ll email a 6-digit code to the address you signed up with.</p>
          )}
          {step === "idle" && (
            <button type="button" className="pill mt-2" disabled={busy} onClick={send}>
              {busy ? "Sending…" : "Send me a code"}
            </button>
          )}
        </>
      )}
      {problem && (
        <p className="join-hint is-bad mt-2" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

function DeleteCard({ username }: { username: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const right = confirm.replace(/^@/, "").toLowerCase() === username;
  return (
    <div className="menu-card is-danger">
      <p className="join-label">Delete account</p>
      {!sure ? (
        <>
          <p className="mt-1 text-sm text-ink-soft">Your wall is taken down for good, and your name, email and photo are removed. Notes you pinned on other walls stay, without your name. We keep a record of the notes and payments, for reports and the law.</p>
          <button type="button" className="pill is-danger mt-2" onClick={() => setSure(true)}>
            Delete my account
          </button>
        </>
      ) : (
        <form
          className="mt-1 flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !right || !password) return;
            setBusy(true);
            setProblem("");
            const answer = await deleteAccount(username, password);
            if (answer.ok) return router.push("/");
            setBusy(false);
            setProblem(answer.message);
          }}
        >
          <p className="text-sm">
            Type <b>{username}</b> and your password to confirm. This can&apos;t be undone, and Wall+ and Reveals you paid for go with it.
          </p>
          <span className="join-input">
            <input value={confirm} onChange={(e) => setConfirm(e.target.value.trim())} aria-label="Your username" placeholder={username} autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </span>
          <span className="join-input">
            <input type="password" value={password} maxLength={200} onChange={(e) => setPassword(e.target.value)} aria-label="Your password" placeholder="Your password" autoComplete="current-password" />
          </span>
          {problem && (
            <p className="join-hint is-bad" role="alert">
              {problem}
            </p>
          )}
          <div className="flex items-center gap-3">
            <button type="submit" className="pill is-danger" disabled={busy || !right || !password}>
              {busy ? "Deleting…" : "Delete forever"}
            </button>
            <button type="button" className="join-link" disabled={busy} onClick={() => setSure(false)}>
              Keep my account
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
