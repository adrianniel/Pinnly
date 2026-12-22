"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Logo } from "../Logo";
import { GateContext, useGate } from "./gate";
import { ask, onOut, setWaiting, useWaiting, type Gate, type OpenGate } from "./live";
import { toast, Toasts } from "./ui";
import "./admin.css";

/*
 * The admin side's frame: who may in (a code after Log in), the ink sidebar
 * that says "you're in admin" at a glance, the top bar with a jump-to-user
 * search, and a session that closes itself after 30 idle minutes. The API
 * decides who is in; this only shows it.
 */

type NavItem = { href: string; label: string; icon: IconName; count?: (c: Counts) => number };
type Counts = { reports: number };

const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Watch", items: [{ href: "/admin", label: "Overview", icon: "overview" }] },
  {
    group: "People",
    items: [
      { href: "/admin/users", label: "Users", icon: "users" },
      { href: "/admin/reports", label: "Reports", icon: "reports", count: (c) => c.reports },
      { href: "/admin/content", label: "Walls & notes", icon: "content" },
      { href: "/admin/feedback", label: "Feedback", icon: "feedback" },
    ],
  },
  { group: "Money", items: [{ href: "/admin/income", label: "Income", icon: "income" }] },
  {
    group: "Site",
    items: [
      { href: "/admin/announcements", label: "Announcements", icon: "announce" },
      { href: "/admin/settings", label: "Site settings", icon: "settings" },
      { href: "/admin/audit", label: "Audit log", icon: "audit" },
    ],
  },
];

/** Screens still on sample data: what's done there changes nothing on Pinnly. */
const SAMPLES = ["/admin/content", "/admin/feedback", "/admin/income", "/admin/announcements", "/admin/settings"];
const isSample = (path: string) => path === "/admin" || SAMPLES.some((p) => path.startsWith(p));

export function AdminShell({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<Gate | null>(null);
  const [error, setError] = useState("");
  const look = useCallback(async () => {
    const answer = await ask<Gate>("/session");
    if (!answer.ok) return setError(answer.message);
    setError("");
    if (answer.state === "open") setWaiting(answer.waiting);
    // Still in: the same session, so the screens aren't drawn again.
    setGate((was) => (was?.state === "open" && answer.state === "open" ? was : answer));
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sets only once the answer is in
    void look();
    return onOut(() => setGate({ state: "none" }));
  }, [look]);

  if (!gate)
    return (
      <div className="adm-root adm-gate">
        {error && (
          <div className="adm-gate-card">
            <p>{error}</p>
            <button type="button" className="adm-btn is-ember mt-4 w-full" onClick={look}>
              Try again
            </button>
          </div>
        )}
      </div>
    );
  if (gate.state !== "open")
    return (
      <div className="adm-root adm-gate">
        {gate.state === "code" ? (
          <CodeStep
            onDone={(open) => {
              setWaiting(open.waiting);
              setGate(open);
            }}
          />
        ) : (
          <NoEntry />
        )}
      </div>
    );
  return (
    <GateContext value={gate}>
      <Frame look={look} onSignOut={() => setGate({ state: "none" })}>
        {children}
      </Frame>
    </GateContext>
  );
}

/** The second step of the admin's log in: a 6-digit code. */
function CodeStep({ onDone }: { onDone: (gate: OpenGate) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ok = /^\d{6}$/.test(code);
  const enter = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError("");
    const answer = await ask<OpenGate>("/code", { code });
    setBusy(false);
    if (answer.ok) return onDone(answer);
    setError(answer.message);
    setCode("");
  };
  return (
    <form
      className="adm-gate-card"
      onSubmit={(e) => {
        e.preventDefault();
        void enter();
      }}
    >
      <span className="adm-gate-pin" aria-hidden />
      <Logo className="text-3xl" />
      <p className="adm-kicker mt-5">Admin · Step 2 of 2</p>
      <h1 className="font-display text-2xl font-bold tracking-tight">Enter your 6-digit code</h1>
      <p className="mt-1 text-sm text-ink-soft">From your authenticator app. It keeps the admin side yours, even if your password gets out.</p>
      <input
        className="adm-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label="6-digit code"
        maxLength={6}
        value={code}
        autoFocus
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        placeholder="••••••"
      />
      {error && (
        <p className="join-note is-error mb-3" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="adm-btn is-ember w-full" disabled={!ok || busy}>
        {busy ? "Checking…" : "Open admin"}
      </button>
    </form>
  );
}

function NoEntry() {
  return (
    <div className="adm-gate-card">
      <span className="adm-gate-pin" aria-hidden />
      <Logo className="text-3xl" />
      <h1 className="mt-5 font-display text-2xl font-bold tracking-tight">This page is for the Pinnly team</h1>
      <p className="mt-1 text-sm text-ink-soft">Log in with the team account to open it.</p>
      <Link href="/#join" className="adm-btn is-ember mt-5 w-full">
        Log in
      </Link>
      <Link href="/" className="adm-btn is-quiet mt-2 w-full">
        Back to Pinnly
      </Link>
    </div>
  );
}

function Frame({ children, look, onSignOut }: { children: ReactNode; look: () => void; onSignOut: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const { me } = useGate();
  const [open, setOpen] = useState(false);
  const [jump, setJump] = useState("");
  const counts: Counts = { reports: useWaiting() };

  // Idle for 30 minutes: signed out, by the API. Any click or key keeps it
  // going; looking every minute whether it's still open doesn't.
  const last = useRef(0);
  useEffect(() => {
    last.current = Date.now();
    const touch = () => {
      if (Date.now() - last.current < 60_000) return;
      last.current = Date.now();
      void ask("/touch", {});
    };
    const tick = window.setInterval(look, 60_000);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    return () => {
      clearInterval(tick);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
    };
  }, [look]);

  // A new page: the menu (on a phone) closes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the route
    setOpen(false);
  }, [path]);

  const signOut = async () => {
    const answer = await ask("/signout", {});
    if (!answer.ok) return toast(answer.message, true);
    onSignOut();
    router.push("/");
  };

  const here = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));

  return (
    <div className={`adm-root adm-frame ${open ? "is-menu-open" : ""}`}>
      <aside className="adm-side" aria-label="Admin">
        <div className="adm-side-brand">
          <Link href="/admin" aria-label="Admin overview">
            <Logo className="text-2xl" />
          </Link>
          <span className="adm-side-tag">Admin</span>
        </div>
        <nav className="adm-nav">
          {NAV.map((g) => (
            <div key={g.group}>
              <p className="adm-nav-group">{g.group}</p>
              {g.items.map((it) => {
                const n = it.count?.(counts) ?? 0;
                return (
                  <Link key={it.href} href={it.href} className="adm-nav-item" aria-current={here(it.href) ? "page" : undefined}>
                    <AdminIcon name={it.icon} />
                    <span>{it.label}</span>
                    {n > 0 && <span className="adm-nav-count">{n}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="adm-side-foot">
          <Link href="/" className="adm-nav-item" target="_blank">
            <AdminIcon name="site" />
            <span>View the site ↗</span>
          </Link>
          <button type="button" className="adm-nav-item" onClick={signOut}>
            <AdminIcon name="signout" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
      <button type="button" className="adm-scrim" aria-label="Close menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />

      <div className="adm-main">
        <header className="adm-top">
          <button type="button" className="adm-icon-btn adm-menu-btn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <AdminIcon name="menu" />
          </button>
          <form
            className="adm-jump"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = jump.trim().replace(/^@/, "");
              if (q) router.push(`/admin/users?q=${encodeURIComponent(q)}`);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="m16 16 4.5 4.5" />
            </svg>
            <input type="search" value={jump} onChange={(e) => setJump(e.target.value)} placeholder="Find a user by name, @username or email" aria-label="Find a user" />
          </form>
          <div className="adm-top-me">
            <span className="adm-live" aria-hidden />
            <span className="hidden sm:inline">@{me.username}</span>
          </div>
        </header>
        {isSample(path) && (
          <p className="adm-banner" role="status">
            Sample data. This page isn&apos;t connected yet, so nothing you do here changes Pinnly.
          </p>
        )}
        <main className="adm-page">{children}</main>
      </div>
      <Toasts />
    </div>
  );
}

/* ------------------------------------------------------------ Icons */

export type IconName = "overview" | "users" | "reports" | "content" | "feedback" | "income" | "announce" | "settings" | "audit" | "site" | "signout" | "menu";

const ICONS: Record<IconName, ReactNode> = {
  overview: <path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z" />,
  users: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.6.6 2.7 2.1 3 4.4" />
    </>
  ),
  reports: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  content: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1.5" />
      <path d="M8 9h8M8 13h5" />
      <circle cx="12" cy="4" r="1.2" />
    </>
  ),
  feedback: <path d="M4.5 4h15c.8 0 1.5.7 1.5 1.5v9.5c0 .8-.7 1.5-1.5 1.5H10l-4.5 3.8v-3.8h-1c-.8 0-1.5-.7-1.5-1.5V5.5C3 4.7 3.7 4 4.5 4Z" />,
  income: (
    <>
      <path d="M4 19h16M6 16V11M10 16V7M14 16v-5M18 16V5" />
    </>
  ),
  announce: <path d="M4 10v4h3l6 4V6l-6 4H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M21.2 12h-2.4M5.2 12H2.8M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7M18.5 18.5l-1.7-1.7M7.2 7.2 5.5 5.5" />
    </>
  ),
  audit: (
    <>
      <path d="M7 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5Z" />
      <path d="M9.5 11h6M9.5 14.5h6M9.5 18h3.5" />
    </>
  ),
  site: <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  signout: <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 8l-4 4 4 4M6 12h10" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
};

export function AdminIcon({ name }: { name: IconName }) {
  return (
    <svg className="adm-icon" viewBox="0 0 24 24" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}
