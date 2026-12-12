"use client";

import { useId, useState } from "react";
import type { FormEvent } from "react";

type Mode = "create" | "login";

/*
 * Where "Get started" leads: one note pinned flat to the wall, still (it does
 * not sway like the other cards, since you write on it). Two tabs on top:
 * make a wall, or log in to yours. Accounts aren't open yet, so sending it
 * only says so.
 */
export function JoinRegion() {
  const [mode, setMode] = useState<Mode>("create");
  const [sent, setSent] = useState(false);
  const id = useId();

  const pick = (m: Mode) => {
    setMode(m);
    setSent(false);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSent(true);
  };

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

      <div className="join-card" data-spot="join-card" data-say="It only takes a minute.">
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

        {/* Keyed by tab, so a switch starts the other form fresh. */}
        <form
          key={mode}
          id={`${id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${mode}-tab`}
          className="join-form"
          onSubmit={submit}
        >
          {mode === "create" ? (
            <>
              <Field label="Your name" name="name" autoComplete="name" placeholder="Juan dela Cruz" />
              <Field label="Your wall's handle" name="handle" autoComplete="username" placeholder="juan" prefix="@" />
              <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@email.com" />
              <Field label="Password" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters" minLength={8} />
              <button type="submit" className="join-submit">
                Create my wall
              </button>
              <p className="join-switch">
                Already have a wall?{" "}
                <button type="button" onClick={() => pick("login")}>
                  Log in
                </button>
              </p>
            </>
          ) : (
            <>
              <Field label="Email or handle" name="login" autoComplete="username" placeholder="you@email.com" />
              <Field label="Password" name="password" type="password" autoComplete="current-password" placeholder="Your password" />
              <button type="submit" className="join-submit">
                Log in
              </button>
              <p className="join-switch">
                New here?{" "}
                <button type="button" onClick={() => pick("create")}>
                  Create an account
                </button>
              </p>
            </>
          )}
          {sent && (
            <p className="join-note" role="status">
              Accounts open soon. Pako is still putting up the walls!
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  prefix,
  ...input
}: {
  label: string;
  prefix?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="join-field">
      <span className="join-label">{label}</span>
      <span className="join-input">
        {prefix && <span aria-hidden>{prefix}</span>}
        <input required type="text" {...input} />
      </span>
    </label>
  );
}
