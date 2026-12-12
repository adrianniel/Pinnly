"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { findAccount, rememberAccount, savePhoto, signIn, WELCOME_BACK, type NewWall } from "./newWall";
import { ARRIVE } from "./wall/travel";
import type { ChangeEvent, FormEvent, InputHTMLAttributes, ReactNode } from "react";

/*
 * Where "Get started" leads: one note pinned flat to the wall, still (it does
 * not sway like the other cards, since you write on it). Everything happens
 * on this one note, step by step:
 *
 *   Create account: Google, or email + password  →  (email only) the 6-digit
 *   code we send  →  set up your wall: name, username, photo.
 *   Log in: Google, or email/username + password; or reset a forgotten
 *   password with a code.
 *
 * Accounts aren't open yet: nothing is sent anywhere, and the last step of
 * each path only says so.
 */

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

const USERNAME = /^[a-z0-9._]{3,20}$/;

export function JoinRegion() {
  const [mode, setMode] = useState<Mode>("create");
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");
  const [google, setGoogle] = useState(false);
  const [done, setDone] = useState(false);
  /** Log in found no wall for this. */
  const [missing, setMissing] = useState("");
  /** Logged in: the card unpins and flies off, then the wall glides in. */
  const [leaving, setLeaving] = useState(false);
  const [wall, setWall] = useState<NewWall | null>(null);
  /** The photo as framed in the setup step, if one was picked. */
  const frameRef = useRef<Frame | null>(null);
  const id = useId();
  const router = useRouter();

  const go = (s: Step) => {
    setStep(s);
    setDone(false);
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
      <h2
        id="join-title"
        tabIndex={-1}
        data-spot="join-title"
        data-say="Let's make your wall!"
        className="tape-label font-display text-4xl font-bold tracking-tight"
      >
        Get your wall
      </h2>

      {step === "terms" ? (
        <TermsStep
          onBack={() => go("setup")}
          onAgree={() => {
            // No server yet: the wall is remembered on this device (a sample
            // account, so Log in finds it) and signed in for this tab.
            if (wall) {
              rememberAccount({ ...wall, email: google ? null : email.trim() || null });
              signIn(wall);
            }
            router.push("/wall");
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
              onSubmit={(e) => {
                stop(e);
                setGoogle(false);
                go("verify");
              }}
            >
              <GoogleButton
                onClick={() => {
                  setGoogle(true);
                  go("setup");
                }}
              />
              <Or />
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <PasswordField label="Password" name="password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} />
              <button type="submit" className="join-submit">
                Continue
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
              onSubmit={(e) => {
                stop(e);
                go("setup");
              }}
            >
              <StepHead n={2} title="Check your email">
                We sent a 6-digit code to <b>{email}</b>.
              </StepHead>
              <CodeField />
              <button type="submit" className="join-submit">
                Verify
              </button>
              <Resend onChange={() => go("start")} />
            </form>
          )}

          {step === "setup" && (
            <form
              className="join-form"
              onSubmit={async (e) => {
                stop(e);
                const form = new FormData(e.currentTarget);
                const frame = frameRef.current;
                // Cut at full quality, the size it is in the photo as uploaded.
                await savePhoto(frame ? await cut(frame) : null).catch(() => undefined);
                setWall({
                  name: String(form.get("name") ?? "").trim(),
                  username: String(form.get("username") ?? ""),
                  hasPhoto: Boolean(frame),
                });
                go("terms");
              }}
            >
              <StepHead n={3} title="Set up your wall">
                {google ? "Signed in with Google. Your name and photo come from it; change them if you like." : "Email verified. Now, whose wall is this?"}
              </StepHead>
              <Field label="Name" name="name" autoComplete="name" placeholder="Juan dela Cruz" />
              <UsernameField />
              <PhotoField onFrame={(f) => (frameRef.current = f)} />
              <button type="submit" className="join-submit">
                Next
              </button>
            </form>
          )}

          {step === "start" && mode === "login" && (
            <form
              className="join-form"
              onSubmit={(e) => {
                stop(e);
                const login = String(new FormData(e.currentTarget).get("login") ?? "");
                const account = findAccount(login);
                if (!account) return setMissing(login.trim());
                if (leaving) return;
                signIn(account);
                // Straight to the wall (no first-time tour), and it greets you back.
                sessionStorage.setItem("pinnly:wall-seen", "1");
                sessionStorage.setItem(WELCOME_BACK, "1");
                setLeaving(true);
                pakoSay(`Welcome back, ${account.name.split(" ")[0] || account.username}!`);
                const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                window.setTimeout(
                  () => {
                    // The wall comes up from below, as the card went up.
                    sessionStorage.setItem(ARRIVE, JSON.stringify({ x: 0, y: window.innerHeight * 0.9, at: Date.now() }));
                    router.push("/wall");
                  },
                  still ? 0 : 900,
                );
              }}
            >
              <GoogleButton onClick={() => setDone(true)} />
              <Or />
              <Field label="Email or username" name="login" autoComplete="username" placeholder="you@email.com" required onChange={() => setMissing("")} />
              <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="Your password" />
              <button type="button" className="join-link self-end" onClick={() => go("forgot")}>
                Forgot password?
              </button>
              <button type="submit" className="join-submit" disabled={leaving}>
                {leaving ? "Opening your wall…" : "Log in"}
              </button>
              <p className="join-switch">
                New here?{" "}
                <button type="button" onClick={() => pick("create")}>
                  Create an account
                </button>
              </p>
              {missing && (
                <p className="join-note is-error" role="alert">
                  No wall for <b>{missing}</b> on this device yet. Check the spelling, or create an account.
                </p>
              )}
              {done && <Soon />}
              <p className="join-sample">Sample login while accounts are being built: walls made on this device, or juan@sample.ph. Any password works.</p>
            </form>
          )}

          {step === "forgot" && (
            <form
              className="join-form"
              onSubmit={(e) => {
                stop(e);
                go("reset");
              }}
            >
              <StepHead title="Forgot your password?">We&apos;ll send a code to your email to set a new one.</StepHead>
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button type="submit" className="join-submit">
                Send code
              </button>
              <button type="button" className="join-link" onClick={() => go("start")}>
                ← Back to log in
              </button>
            </form>
          )}

          {step === "reset" && (
            <form
              className="join-form"
              onSubmit={(e) => {
                stop(e);
                setDone(true);
              }}
            >
              <StepHead title="Set a new password">
                Enter the code we sent to <b>{email}</b>.
              </StepHead>
              <CodeField />
              <PasswordField label="New password" name="new-password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} />
              <button type="submit" className="join-submit">
                Save password
              </button>
              <Resend onChange={() => go("forgot")} />
              {done && <Soon />}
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
function TermsStep({ onBack, onAgree }: { onBack: () => void; onAgree: () => void }) {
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

  // A screen tall enough to show it all at once has nothing to scroll.
  useEffect(() => {
    const t = window.setTimeout(track, 60);
    return () => clearTimeout(t);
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
          <button type="submit" className="join-submit">
            Agree &amp; create my wall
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
      Accounts open soon. Pako is still putting up the walls!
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
function Resend({ onChange }: { onChange: () => void }) {
  const [left, setLeft] = useState(60);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);
  return (
    <p className="join-switch">
      <button type="button" disabled={left > 0} onClick={() => setLeft(60)}>
        {left > 0 ? `Resend code in ${left}s` : "Resend code"}
      </button>
      {" · "}
      <button type="button" onClick={onChange}>
        Change email
      </button>
    </p>
  );
}

function UsernameField() {
  const [name, setName] = useState("");
  const ok = USERNAME.test(name);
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
      onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9._]/g, ""))}
      hint={
        <p className={`join-hint ${name && !ok ? "is-bad" : ""}`}>
          {name && ok ? `Your wall will be @${name}` : "3–20 letters, numbers, . or _"}
        </p>
      }
    />
  );
}

/** Optional: a photo for the middle of your wall. */
/** The crop box, in px; the wall shows the same square, cut from it. */
const CROP = 160;
const ZOOM_MAX = 3;

type Crop = { x: number; y: number; zoom: number };

/** A photo and how it's framed in the box. */
type Frame = { img: HTMLImageElement; crop: Crop; type: string };

/**
 * What's in the box, cut from the photo itself at its own resolution: no
 * scaling down. PNG and WebP stay as they are; anything else is a JPEG at
 * near-full quality.
 */
function cut({ img, crop, type }: Frame): Promise<Blob | null> {
  const k = (CROP / Math.min(img.naturalWidth, img.naturalHeight)) * crop.zoom;
  const side = Math.round(CROP / k);
  const c = document.createElement("canvas");
  c.width = c.height = side;
  const g = c.getContext("2d");
  if (!g) return Promise.resolve(null);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, Math.round(-crop.x / k), Math.round(-crop.y / k), side, side, 0, 0, side, side);
  const keep = type === "image/png" || type === "image/webp";
  return new Promise((resolve) => c.toBlob(resolve, keep ? type : "image/jpeg", 0.95));
}

/*
 * Profile photo: pick one, then frame it. The photo sits in a square box,
 * the same square the wall shows: drag it to choose which part shows, and
 * zoom with the slider (or the scroll wheel). What's in the box is what
 * goes on the wall, saved in a hidden field as a small JPEG.
 */
function PhotoField({ onFrame }: { onFrame: (f: Frame | null) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [type, setType] = useState("");
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, zoom: 1 });
  const drag = useRef<{ id: number; x: number; y: number; from: Crop } | null>(null);

  // The photo covers the box at zoom 1; it can never be moved off it.
  const fit = (c: Crop, image = img): Crop => {
    if (!image) return c;
    const k = (CROP / Math.min(image.naturalWidth, image.naturalHeight)) * c.zoom;
    const w = image.naturalWidth * k;
    const h = image.naturalHeight * k;
    return { zoom: c.zoom, x: clamp(c.x, CROP - w, 0), y: clamp(c.y, CROP - h, 0) };
  };

  // The box shows the photo from its object URL: let it go once it's replaced.
  useEffect(() => {
    if (!img) return;
    return () => URL.revokeObjectURL(img.src);
  }, [img]);

  // The setup step cuts it out when you go on.
  useEffect(() => {
    onFrame(img ? { img, crop, type } : null);
  }, [img, crop, type, onFrame]);

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const image = new Image();
    image.onload = () => {
      // Start centred.
      const k = CROP / Math.min(image.naturalWidth, image.naturalHeight);
      setImg(image);
      setType(f.type);
      setCrop({ zoom: 1, x: (CROP - image.naturalWidth * k) / 2, y: (CROP - image.naturalHeight * k) / 2 });
      // The note just got taller: move the wall just enough to show all of it.
      requestAnimationFrame(() =>
        window.dispatchEvent(new CustomEvent("wall-refit", { detail: { show: document.querySelector(".join-card") } })),
      );
    };
    image.src = url;
  };

  /** Zoom about the middle of the box, so what's centred stays centred. */
  const zoomTo = (zoom: number) =>
    setCrop((c) => {
      const z = clamp(zoom, 1, ZOOM_MAX);
      const r = z / c.zoom;
      const mid = CROP / 2;
      return fit({ zoom: z, x: mid - (mid - c.x) * r, y: mid - (mid - c.y) * r });
    });

  const k = img ? (CROP / Math.min(img.naturalWidth, img.naturalHeight)) * crop.zoom : 1;
  // The box is drawn in wall px, and the wall may be zoomed: moves are scaled back.
  const scaleOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1;

  return (
    <div className="join-field">
      <span className="join-label">Profile photo (optional)</span>
      {img ? (
        <div className="join-crop-wrap">
          <div
            className="join-crop"
            role="img"
            aria-label="Your photo, as your wall will show it. Drag to move it."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: crop };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const s = scaleOf(e.currentTarget);
              setCrop(fit({ zoom: d.from.zoom, x: d.from.x + (e.clientX - d.x) / s, y: d.from.y + (e.clientY - d.y) / s }));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(e) => zoomTo(crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.src}
              alt=""
              draggable={false}
              style={{ width: img.naturalWidth * k, height: img.naturalHeight * k, translate: `${crop.x}px ${crop.y}px` }}
            />
          </div>
          <div className="join-crop-tools">
            <p className="join-hint">Drag to move it, zoom to fit.</p>
            <label className="join-zoom">
              <span aria-hidden>−</span>
              <input
                type="range"
                min={1}
                max={ZOOM_MAX}
                step={0.01}
                value={crop.zoom}
                aria-label="Zoom"
                onChange={(e) => zoomTo(Number(e.target.value))}
              />
              <span aria-hidden>+</span>
            </label>
            <label className="join-link cursor-pointer self-start">
              Change photo
              <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} />
            </label>
          </div>
        </div>
      ) : (
        <div className="join-photo">
          <span className="join-photo-frame">
            <span aria-hidden>?</span>
          </span>
          <label className="join-link cursor-pointer">
            Add a photo
            <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} />
          </label>
        </div>
      )}
    </div>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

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
          <b>Paying.</b> Wall+ is a one-time ₱59 per wall extension, not a subscription. Reveal is ₱99 per note.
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
          Delete your account any time, and your wall and its notes go with it.
        </li>
        <li>
          <b>Cookies.</b> Only to keep you signed in.
        </li>
      </ul>
    </div>
  );
}
