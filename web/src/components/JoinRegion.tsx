"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandLoader } from "./BrandLoader";
import { Price } from "./site";
import { api, type ApiUser } from "./api";
import { ARRIVE_BRAND, enter, PHOTO_LOST, savePhotoSource, WELCOME_BACK, type NewWall, type PhotoSource } from "./newWall";
import { putPhoto } from "./wall/account";
import { cut, PhotoField, sourceOf, type Frame } from "./PhotoField";
import { cleanInviter, INVITED_BY } from "./wall/invite";
import { isReserved } from "./admin/session";
import type { FormEvent, InputHTMLAttributes, ReactNode } from "react";
import { session } from "./storage";

/*
 * Where "Get started" leads: one note pinned flat to the wall, still (it does
 * not sway like the other cards, since you write on it). Everything happens
 * on this one note, step by step:
 *
 *   Create account: email + password  →  the 6-digit code we send  →  set up
 *   your wall: name, username, photo  →  the terms. The account is made only
 *   then, in one go; until that, what you typed stays on this note.
 *   Log in: email/username + password; or reset a forgotten password with a
 *   code.
 *
 * Google isn't connected yet: its button says so. The team account logs in here
 * too, and goes on to the admin side's code step (see admin/session.ts).
 */

/** The API's answer to logging in. */
type Welcome = { user: ApiUser } | { admin: true };

type Step = "start" | "verify" | "setup" | "terms" | "forgot" | "reset";

/** What Pako says as you reach each step; he flies to the note to say it. */
const PAKO_LINES: Partial<Record<Step, string>> = {
  verify: "Check your inbox. Your code is on its way!",
  setup: "Now the fun part: make it yours.",
  terms: "One quick read before your wall goes up. Scroll to the end and I'll unlock the boxes!",
  forgot: "Happens to everyone. I forget where I hide my seeds.",
  reset: "Pick one you'll remember this time.",
};

/** Ask Pako (on the wall, in HeroWall) to fly to a spot and say something. */
const pakoSay = (text: string) =>
  window.dispatchEvent(new CustomEvent("pako-say", { detail: { spot: "join-card", text } }));
type Mode = "create" | "login";

/** Which terms are agreed to: change it with the text in Terms. */
const TERMS_VERSION = "2026-12-22";

const USERNAME = /^[a-z0-9._]{3,20}$/;

export function JoinRegion() {
  const [mode, setMode] = useState<Mode>("create");
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");
  /** Kept only here until the account is made: the password, and the code that was right. */
  const [password, setPassword] = useState("");
  const codeRef = useRef("");
  /** The Google button was pressed: it isn't connected yet. */
  const [done, setDone] = useState(false);
  /** Why the last try didn't go through, in the API's words. */
  const [problem, setProblem] = useState("");
  /** Waiting for the API: the buttons wait too. */
  const [busy, setBusy] = useState(false);
  /** Logged in: the card unpins and flies off, then the Pinnly cover comes up. */
  const [leaving, setLeaving] = useState(false);
  /** On the way to the wall: the Pinnly cover, Pako flying in the P's place. The wall lifts it. */
  const [cover, setCover] = useState(false);
  /** Timers on the way out: gone with the page, so leaving it first doesn't pull you back. */
  const pending = useRef<number[]>([]);
  const after = (fn: () => void, ms: number) => pending.current.push(window.setTimeout(fn, ms));
  useEffect(() => () => pending.current.forEach(clearTimeout), []);
  /** Up comes the cover; once it's in, on to the wall. */
  const toWall = (wait = 0) => {
    session.set(ARRIVE_BRAND, "1");
    router.prefetch("/wall");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    after(() => setCover(true), still ? 0 : wait);
    after(() => router.push("/wall"), still ? 0 : wait + 420);
  };
  const [wall, setWall] = useState<NewWall | null>(null);
  /** The photo as framed in the setup step, if one was picked. */
  const frameRef = useRef<Frame | null>(null);
  /** That photo, cut: sent once the account is made. */
  const photoRef = useRef<{ blob: Blob; source: PhotoSource } | null>(null);
  const id = useId();
  const router = useRouter();
  /** Came from a friend's invite link: who sent it. */
  const [invitedBy, setInvitedBy] = useState("");

  // An invite link (/?invite=username): remember who sent it, tidy the address,
  // and once the site is in view, glide straight to "Create account".
  useEffect(() => {
    const by = cleanInviter(new URLSearchParams(window.location.search).get("invite"));
    let t = 0;
    const open = () => {
      t = window.setTimeout(() => (window.location.hash = "join"), 600);
    };
    if (by) {
      session.set(INVITED_BY, by);
      window.history.replaceState(null, "", "/");
      if (document.documentElement.dataset.revealed !== undefined) open();
      else window.addEventListener("pinnly:revealed", open, { once: true });
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address and sessionStorage exist only after mount
    setInvitedBy(by || session.get(INVITED_BY) || "");
    return () => {
      window.removeEventListener("pinnly:revealed", open);
      clearTimeout(t);
    };
  }, []);

  /** Ask the API, one thing at a time. What went wrong shows on the note; null means it did. */
  const ask = async <T,>(path: string, body?: object) => {
    if (busy) return null;
    setBusy(true);
    setProblem("");
    const answer = await api<T>(path, body);
    setBusy(false);
    if (answer.ok) return answer;
    setProblem(answer.message);
    return null;
  };
  const sendCode = () => ask("/auth/signup/start", { email, password });
  const sendReset = () => ask("/auth/password/forgot", { email });
  /** Logged in: the card flies off, and on to the wall. */
  const enterWall = (user: ApiUser) => {
    const account = enter(user);
    // Straight to the wall (no first-time tour), and it greets you back.
    session.set("pinnly:wall-seen", "1");
    session.set(WELCOME_BACK, "1");
    setLeaving(true);
    pakoSay(`Welcome back, ${account.name.split(" ")[0] || account.username}!`);
    // The wall carries the cover on, and lifts it.
    toWall(760);
  };

  /** In: to their wall, or for the team account, to the admin side's code step. */
  const welcome = (answer: Welcome) => {
    if (!("admin" in answer)) return enterWall(answer.user);
    setLeaving(true);
    pakoSay("Oh, it's the boss! One more step.");
    router.prefetch("/admin");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    after(() => router.push("/admin"), still ? 0 : 820);
  };

  const go = (s: Step) => {
    setStep(s);
    setDone(false);
    setProblem("");
    // Once the new step is on the note, let the wall fit the view to it.
    requestAnimationFrame(() => window.dispatchEvent(new Event("wall-refit")));
    const line = PAKO_LINES[s];
    if (line) pakoSay(line);
  };
  const pick = (m: Mode) => {
    setMode(m);
    go("start");
  };
  const stop = (e: FormEvent<HTMLFormElement>) => e.preventDefault();

  return (
    <div className="region-stack">
      {cover &&
        createPortal(
          <div className="brand-cover" aria-hidden>
            <BrandLoader ready={false} />
          </div>,
          document.body,
        )}
      <h2
        id="join-title"
        tabIndex={-1}
        data-spot="join-title"
        data-say="Let's make your wall!"
        className="tape-label font-display text-4xl font-bold tracking-tight"
      >
        Get your wall
      </h2>
      {invitedBy && (
        <p className="join-invited">
          <b>@{invitedBy}</b> invited you to Pinnly
        </p>
      )}

      {step === "terms" ? (
        <TermsStep
          onBack={() => go("setup")}
          busy={busy || cover}
          problem={problem}
          onAgree={async () => {
            if (!wall || cover) return;
            // This makes the account, and signs in.
            const made = await ask<{ user: ApiUser }>("/auth/signup/complete", {
              email,
              password,
              code: codeRef.current,
              name: wall.name,
              username: wall.username,
              terms: TERMS_VERSION,
              agree: true,
              age: true,
            });
            if (!made) return;
            const pic = photoRef.current;
            if (pic) {
              // The account is made either way; the wall says if the photo didn't make it.
              setBusy(true);
              const sent = await putPhoto(pic.blob);
              if (sent.ok) {
                made.user.photo = sent.photo;
                await savePhotoSource(made.user.username, { ...pic.source, of: sent.photo }).catch(() => undefined);
              } else session.set(PHOTO_LOST, "1");
              setBusy(false);
            }
            enter(made.user);
            // A new account: build the wall and offer the tour, whoever was here before.
            session.remove("pinnly:wall-seen");
            // The wall picks up the cover and builds itself under it.
            toWall();
          }}
        />
      ) : (
      <div className={`join-card ${leaving ? "is-leaving" : ""}`} data-spot="join-card" data-say="It only takes a minute.">
        {step === "start" && (
          <div className="join-tabs" role="tablist" aria-label="Create an account or log in">
            {(["create", "login"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                id={`${id}-${m}-tab`}
                aria-selected={mode === m}
                aria-controls={`${id}-panel`}
                className="join-tab"
                onClick={() => pick(m)}
              >
                {m === "create" ? "Create account" : "Log in"}
              </button>
            ))}
          </div>
        )}

        {/* Keyed by where you are, so each step starts fresh. */}
        <div key={`${mode}-${step}`} id={`${id}-panel`} role={step === "start" ? "tabpanel" : undefined} aria-labelledby={step === "start" ? `${id}-${mode}-tab` : undefined}>
          {step === "start" && mode === "create" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                if (await sendCode()) go("verify");
              }}
            >
              <GoogleButton onClick={() => setDone(true)} />
              {done && <Soon />}
              <Or />
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <PasswordField label="Password" name="password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} />
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={busy}>
                {busy ? "Sending your code…" : "Continue"}
              </button>
              <p className="join-switch">
                Already have a wall?{" "}
                <button type="button" onClick={() => pick("login")}>
                  Log in
                </button>
              </p>
            </form>
          )}

          {step === "verify" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                const code = String(new FormData(e.currentTarget).get("code") ?? "");
                if (!(await ask("/auth/signup/verify", { email, code }))) return;
                codeRef.current = code;
                go("setup");
              }}
            >
              <StepHead n={2} title="Check your email">
                We sent a 6-digit code to <b>{email}</b>.
              </StepHead>
              <CodeField />
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={busy}>
                {busy ? "Checking…" : "Verify"}
              </button>
              <Resend onSend={sendCode} onChange={() => go("start")} />
            </form>
          )}

          {step === "setup" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                const form = new FormData(e.currentTarget);
                const username = String(form.get("username") ?? "");
                const name = String(form.get("name") ?? "").trim();
                const frame = frameRef.current;
                const answer = await ask<{ free: boolean }>(`/auth/username/${encodeURIComponent(username)}`);
                if (!answer) return;
                if (!answer.free) return setProblem("Someone has that username. Try another.");
                // Cut at full quality, the size it is in the photo as uploaded.
                const blob = frame ? await cut(frame) : null;
                photoRef.current = frame && blob ? { blob, source: sourceOf(frame) } : null;
                setWall({ name, username, photo: null });
                go("terms");
              }}
            >
              <StepHead n={3} title="Set up your wall">
                Email verified. Now, whose wall is this?
              </StepHead>
              <Field label="Name" name="name" autoComplete="name" placeholder="Juan dela Cruz" maxLength={60} defaultValue={wall?.name} />
              <UsernameField start={wall?.username} />
              <PhotoField
                label="Profile photo (optional)"
                onFrame={(f) => (frameRef.current = f)}
                // The note just got taller: move the wall just enough to show all of it.
                onPicked={() =>
                  window.dispatchEvent(new CustomEvent("wall-refit", { detail: { show: document.querySelector(".join-card") } }))
                }
              />
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={busy}>
                {busy ? "Checking…" : "Next"}
              </button>
            </form>
          )}

          {step === "start" && mode === "login" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                const form = new FormData(e.currentTarget);
                if (leaving) return;
                const answer = await ask<Welcome>("/auth/login", { login: String(form.get("login") ?? ""), password: String(form.get("password") ?? "") });
                if (answer) welcome(answer);
              }}
            >
              <GoogleButton onClick={() => setDone(true)} />
              <Or />
              <Field label="Email or username" name="login" autoComplete="username" placeholder="you@email.com" required />
              <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="Your password" />
              <button type="button" className="join-link self-end" onClick={() => go("forgot")}>
                Forgot password?
              </button>
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={leaving || busy}>
                {busy ? "Logging in…" : leaving ? "Opening your wall…" : "Log in"}
              </button>
              <p className="join-switch">
                New here?{" "}
                <button type="button" onClick={() => pick("create")}>
                  Create an account
                </button>
              </p>
              {done && <Soon />}
            </form>
          )}

          {step === "forgot" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                if (await sendReset()) go("reset");
              }}
            >
              <StepHead title="Forgot your password?">We&apos;ll send a code to your email to set a new one.</StepHead>
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={busy}>
                {busy ? "Sending…" : "Send code"}
              </button>
              <button type="button" className="join-link" onClick={() => go("start")}>
                ← Back to log in
              </button>
            </form>
          )}

          {step === "reset" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                if (leaving) return;
                const form = new FormData(e.currentTarget);
                const answer = await ask<Welcome>("/auth/password/reset", {
                  email,
                  code: String(form.get("code") ?? ""),
                  password: String(form.get("new-password") ?? ""),
                });
                if (answer) welcome(answer);
              }}
            >
              <StepHead title="Set a new password">
                If <b>{email}</b> has an account, a code is on its way there.
              </StepHead>
              <CodeField />
              <PasswordField label="New password" name="new-password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} maxLength={200} />
              <Problem text={problem} />
              <button type="submit" className="join-submit" disabled={busy || leaving}>
                {busy ? "Saving…" : "Save password"}
              </button>
              <Resend onSend={sendReset} onChange={() => go("forgot")} />
            </form>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

/** The parts of the terms, in order; the progress card ticks each off as you reach it. */
const PARTS = ["Terms of Service", "Privacy Policy"] as const;

/*
 * Step 4: two notes side by side. The left one is the terms and privacy
 * notice, with room to read; the right one follows along as you scroll it,
 * and only once you've reached the end can you tick the boxes and agree.
 * On a phone the two stack, the reading on top.
 */
function TermsStep({ busy, problem, onBack, onAgree }: { busy: boolean; problem: string; onBack: () => void; onAgree: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const [read, setRead] = useState(0);
  const [reached, setReached] = useState(0);
  const done = read >= 1;

  const track = () => {
    const box = boxRef.current;
    if (!box) return;
    const room = box.scrollHeight - box.clientHeight;
    const k = room <= 4 ? 1 : Math.min(1, box.scrollTop / (room - 4));
    // Our own scroll thumb: the system one paints jagged on a tilted note.
    const thumb = thumbRef.current;
    if (thumb) {
      const size = room <= 0 ? 1 : box.clientHeight / box.scrollHeight;
      thumb.style.height = `${size * 100}%`;
      thumb.style.top = `${(room <= 0 ? 0 : box.scrollTop / room) * (1 - size) * 100}%`;
      thumb.parentElement?.toggleAttribute("hidden", room <= 0);
    }
    // Progress only goes up: scrolling back to re-read doesn't take it away.
    setRead((r) => Math.max(r, k));
    const bottom = box.scrollTop + box.clientHeight;
    const heads = [...box.querySelectorAll("h4")];
    const n = heads.filter((h, i) => {
      // A part counts as read once the next one (or the end) is in view.
      const next = heads[i + 1];
      return next ? next.offsetTop - box.offsetTop <= bottom - 20 : k >= 1;
    }).length;
    setReached((r) => Math.max(r, n));
  };

  // A screen tall enough to show it all at once has nothing to scroll; and if
  // the box grows later (window resized, phone turned, zoom), measure again.
  useEffect(() => {
    const t = window.setTimeout(track, 60);
    const box = boxRef.current;
    const seen = box && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => track()) : null;
    if (box && seen) {
      seen.observe(box);
      if (box.firstElementChild) seen.observe(box.firstElementChild);
    }
    return () => {
      clearTimeout(t);
      seen?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!done) return;
    pakoSay("All read! Now tick the boxes.");
    // On a phone the boxes may be below the screen: bring them into view.
    window.dispatchEvent(new CustomEvent("wall-refit", { detail: { show: document.querySelector(".join-progress") } }));
  }, [done]);

  return (
    <div className="join-pair">
      <div className="join-card join-terms" data-spot="join-card" data-say="Take your time.">
        <StepHead n={4} title="Terms & privacy" />
        <div className="join-scroll-wrap">
          <Terms boxRef={boxRef} onScroll={track} />
          <span className="join-rail" aria-hidden>
            <span ref={thumbRef} />
          </span>
        </div>
      </div>

      <form
        className="join-card join-form join-progress"
        data-spot="join-progress"
        data-say={done ? "Tick, tick, and you're in!" : "Keep scrolling!"}
        onSubmit={(e) => {
          e.preventDefault();
          onAgree();
        }}
      >
        <div>
          <p className="join-label">Your reading</p>
          <p className="join-pct font-display" aria-live="polite">
            {Math.round(read * 100)}%
          </p>
        </div>
        <div
          className="join-thread"
          role="progressbar"
          aria-label="How much of the terms you've read"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(read * 100)}
        >
          <span style={{ width: `${read * 100}%` }} />
          <i style={{ left: `${read * 100}%` }} aria-hidden />
        </div>
        <ul className="join-parts">
          {PARTS.map((part, i) => (
            <li key={part} className={reached > i ? "is-read" : ""}>
              <span aria-hidden>{reached > i ? "✓" : i + 1}</span>
              {part}
            </li>
          ))}
        </ul>
        <p className={`join-hint ${done ? "" : "is-locked"}`}>
          {done ? "Thanks for reading! Tick both to finish." : "Read to the end to unlock the boxes."}
        </p>
        <fieldset disabled={!done} className="join-form">
          <Check name="agree">I&apos;ve read and agree to the Terms of Service and Privacy Policy.</Check>
          <Check name="age">I&apos;m 13 or older (under 18, with a parent&apos;s or guardian&apos;s okay).</Check>
          <Problem text={problem} />
          <button type="submit" className="join-submit" disabled={busy}>
            {busy ? "Making your wall…" : <>Agree &amp; create my wall</>}
          </button>
        </fieldset>
        <button type="button" className="join-link" onClick={onBack}>
          ← Back
        </button>
      </form>
    </div>
  );
}

function Soon() {
  return (
    <p className="join-note" role="status">
      Google isn&apos;t connected yet. Use your email for now.
    </p>
  );
}

/** Why the last try didn't go through. */
function Problem({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="join-note is-error" role="alert">
      {text}
    </p>
  );
}

function StepHead({ n, title, children }: { n?: number; title: string; children?: ReactNode }) {
  return (
    <div>
      {n && <p className="join-label">Step {n} of 4</p>}
      <h3 className="mt-1 font-display text-xl font-bold tracking-tight">{title}</h3>
      {children && <p className="mt-1 text-sm leading-relaxed text-ink-soft">{children}</p>}
    </div>
  );
}

function Or() {
  return (
    <p className="join-or" aria-hidden>
      <span>or</span>
    </p>
  );
}

function GoogleButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="join-google" onClick={onClick}>
      <svg viewBox="0 0 48 48" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      Continue with Google
    </button>
  );
}

function Field({
  label,
  prefix,
  end,
  hint,
  ...input
}: {
  label: string;
  prefix?: string;
  end?: ReactNode;
  hint?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="join-field">
      <label className="join-field">
        <span className="join-label">{label}</span>
        <span className="join-input">
          {prefix && <span aria-hidden>{prefix}</span>}
          <input required type="text" {...input} />
          {end}
        </span>
      </label>
      {hint}
    </div>
  );
}

/** A password you can show, to check what you typed. */
function PasswordField(props: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...props}
      type={shown ? "text" : "password"}
      end={
        <button
          type="button"
          className="join-show"
          aria-pressed={shown}
          aria-label={shown ? "Hide password" : "Show password"}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? "Hide" : "Show"}
        </button>
      }
    />
  );
}

function CodeField() {
  const [code, setCode] = useState("");
  return (
    <Field
      label="6-digit code"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      placeholder="••••••"
      className="join-code"
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
    />
  );
}

/** Send the code again (after a minute), or go back to fix the email. */
function Resend({ onSend, onChange }: { onSend: () => Promise<unknown>; onChange: () => void }) {
  const [left, setLeft] = useState(60);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  return (
    <p className="join-switch">
      <button type="button" disabled={left > 0} onClick={async () => (await onSend()) && setLeft(60)}>
        {left > 0 ? `Resend code in ${left}s` : "Resend code"}
      </button>
      {" · "}
      <button type="button" onClick={onChange}>
        Change email
      </button>
    </p>
  );
}

function UsernameField({ start = "" }: { start?: string }) {
  const [name, setName] = useState(start);
  const reserved = isReserved(name);
  const ok = USERNAME.test(name) && !reserved;
  return (
    <Field
      label="Username"
      name="username"
      autoComplete="username"
      placeholder="juan"
      prefix="@"
      minLength={3}
      maxLength={20}
      pattern="[a-z0-9._]{3,20}"
      value={name}
      onChange={(e) => {
        const next = e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, "");
        setName(next);
        e.target.setCustomValidity(isReserved(next) ? "That username is kept for the Pinnly team." : "");
      }}
      hint={
        <p className={`join-hint ${name && !ok ? "is-bad" : ""}`}>
          {reserved ? "That one's kept for the Pinnly team. Try another." : name && ok ? `Your wall will be @${name}` : "3–20 letters, numbers, . or _"}
        </p>
      }
    />
  );
}


function Check({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="join-check">
      <input type="checkbox" name={name} required />
      <span>{children}</span>
    </label>
  );
}

/*
 * The terms and privacy notice, short and plain. A first draft for Pinnly,
 * not legal advice: have it checked before accounts open.
 */
function Terms({ boxRef, onScroll }: { boxRef: React.RefObject<HTMLDivElement | null>; onScroll: () => void }) {
  return (
    <div ref={boxRef} onScroll={onScroll} className="join-scroll" tabIndex={0} aria-label="Terms of Service and Privacy Policy">
      <h4>Terms of Service</h4>
      <ol>
        <li>
          <b>Be kind.</b> No bullying, threats, hate, sexual content, or sharing someone&apos;s private info. Anonymous
          notes follow the same rules.
        </li>
        <li>
          <b>Your wall, your call.</b> You can move the notes on your wall and take some down (Free: up to 5; Wall+: any).
          We may remove notes or accounts that break these rules.
        </li>
        <li>
          <b>Anonymous isn&apos;t forever.</b> We keep who pinned each note, to handle reports and when the law requires
          it. A wall&apos;s owner sees the hint you leave, and can pay to reveal who pinned a note: your username, and a
          way to visit your wall and add you as a friend. Only pin what you&apos;d stand behind.
        </li>
        <li>
          <b>Friends.</b> You can add people as friends, and they can add you. Either of you can unfriend at any time.
        </li>
        <li>
          <b>Paying.</b> Wall+ is a one-time <Price of="extension" /> per wall extension, not a subscription. Reveal is <Price of="reveal" /> per note.
          You pay with QR Ph, GCash or Maya on the page of SikatPay, our payment provider, so we never see your wallet or bank
          details. Your app shows the receiver as PMP BONGGOT TECH, the company behind it. If what you paid for
          doesn&apos;t arrive, tell us through Feedback: we&apos;ll add it or send your money back ourselves.
        </li>
        <li>
          <b>Changes.</b> If these terms change, we&apos;ll tell you here before they take effect.
        </li>
      </ol>
      <h4>Privacy Policy</h4>
      <ul>
        <li>
          <b>What we collect.</b> Your name, username, email, photo, and the notes you pin and receive. If you use
          Google, we get your Google name, email and photo.
        </li>
        <li>
          <b>Why.</b> To run your wall, sign you in, and keep Pinnly safe. We don&apos;t sell your data.
        </li>
        <li>
          <b>Who sees what.</b> Your wall, photo and its notes can be seen by anyone with its link, and your friends
          list by your friends. If you pin anonymously, a wall&apos;s owner who pays to reveal that note sees your
          username. Your email is never shown.
        </li>
        <li>
          <b>Your rights.</b> Under the Philippine Data Privacy Act of 2012, you can see, correct, or delete your data.
        </li>
        <li>
          <b>Deleting your account.</b> You can do it any time. Your wall is taken down, and your name, email and photo are
          removed. Notes you pinned on other walls stay there, without your name. We keep a record of the notes, and
          of payments, to handle reports and when the law requires it.
        </li>
        <li>
          <b>Cookies.</b> Only to keep you signed in. We count how many visits a wall gets, but keep no record of whose they
          were; for that your browser holds a random number that says nothing about you.
        </li>
      </ul>
    </div>
  );
}
