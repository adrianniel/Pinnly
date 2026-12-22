"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Avatar } from "../wall/Avatar";
import { USERS, type AdminUser, type UserStatus } from "./data";
import { useAdminState } from "./store";

/*
 * The admin side's building blocks, shared by every screen so they look and
 * act the same: page heads, stat cards, badges, a side drawer, a confirm
 * step that asks why, filter chips, a search box, small charts, and toasts.
 * Styles are in admin.css, all under "adm-".
 */

/* ------------------------------------------------------------ Layout */

export function PageHead({ kicker, title, sub, actions }: { kicker?: string; title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="adm-head">
      <div className="min-w-0">
        {kicker && <p className="adm-kicker">{kicker}</p>}
        <h1 className="adm-title">{title}</h1>
        {sub && <p className="adm-sub">{sub}</p>}
      </div>
      {actions && <div className="adm-head-actions">{actions}</div>}
    </header>
  );
}

/** A paper card; give it a title for a labelled section. */
export function Card({ title, aside, children, className = "" }: { title?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`adm-card ${className}`}>
      {(title || aside) && (
        <div className="adm-card-head">
          {title && <h2 className="adm-card-title">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "muted" | "ember";

/** A number that matters, with how it moved. */
export function Stat({ label, value, delta, hint, tone }: { label: string; value: ReactNode; delta?: number; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className={`adm-stat ${tone ? `is-${tone}` : ""}`}>
      <p className="adm-stat-label">{label}</p>
      <p className="adm-stat-value">{value}</p>
      {(delta !== undefined || hint) && (
        <p className="adm-stat-hint">
          {delta !== undefined && (
            <span className={delta > 0 ? "is-up" : delta < 0 ? "is-down" : ""}>
              {delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {Math.abs(delta)}%
            </span>
          )}{" "}
          {hint}
        </p>
      )}
    </div>
  );
}

export function Badge({ tone = "muted", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`adm-badge is-${tone}`}>{children}</span>;
}

const STATUS_TONE: Record<UserStatus, Tone> = { active: "ok", warned: "warn", suspended: "bad", banned: "bad" };
export const StatusBadge = ({ status }: { status: UserStatus }) => <Badge tone={STATUS_TONE[status]}>{status}</Badge>;

/** Avatar, name and @username; the name opens their profile in Users. Give `person` for a real account; a username alone is looked up in the sample ones. */
export function Person({ size = 28, sub, ...who }: { size?: number; sub?: ReactNode } & ({ username: string; person?: undefined } | { person: { username: string; name: string; photo?: string | null } })) {
  const username = who.person?.username ?? (who as { username: string }).username;
  const u = who.person ?? USERS.find((x) => x.username === username);
  const person = { name: u?.name ?? username, username, photo: who.person?.photo };
  return (
    <span className="adm-person">
      <Avatar person={person} size={size} />
      <span className="min-w-0">
        <Link className="adm-person-name" href={`/admin/users?u=${encodeURIComponent(username)}`}>
          {u?.name ?? `@${username}`}
        </Link>
        <span className="adm-person-sub">{sub ?? `@${username}`}</span>
      </span>
    </span>
  );
}

/** The sample users with the admin's changes on top (status, verified). */
export function useUsers(): AdminUser[] {
  const s = useAdminState();
  return USERS.map((u) => {
    const o = s.users[u.username];
    return o ? { ...u, status: o.status ?? u.status, verified: o.verified ?? u.verified } : u;
  });
}

/* ------------------------------------------------------------ Controls */

export function SearchBox({ value, onChange, placeholder = "Search", label }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return (
    <label className="adm-search">
      <span className="sr-only">{label ?? placeholder}</span>
      <svg viewBox="0 0 24 24" aria-hidden>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </svg>
      <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** One-of filter chips, each with an optional count. */
export function Chips<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div className="adm-chips" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className="adm-chip" onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined && <span className="adm-chip-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: ReactNode }) {
  return (
    <label className="adm-toggle">
      <span>
        <b>{label}</b>
        {sub && <small>{sub}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="adm-empty">
      <span className="adm-empty-pin" aria-hidden />
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <p className="text-sm text-ink-soft">{children}</p>}
    </div>
  );
}

/** While real data loads, or when it couldn't. */
export function Loading({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <Card>
      {error ? (
        <div className="flex flex-col items-center gap-3">
          <Empty title="This didn't load">{error}</Empty>
          <button type="button" className="adm-btn is-quiet" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : (
        <p className="text-sm text-ink-soft" role="status">
          Loading…
        </p>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------ Panels */

/** Layers open now, the top one last: only it answers Escape and Tab. */
const layers: object[] = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * A layer over the page (drawer, confirm step): focus goes into it and back to
 * what opened it when it closes, Tab and Shift+Tab stay inside it, and Escape
 * closes the top layer only, not a drawer behind a confirm step.
 */
export function useLayer(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  // Callers pass a new onClose each render: keep the latest without re-running the effect.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const me = {};
    layers.push(me);
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = ref.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    const key = (e: KeyboardEvent) => {
      if (layers[layers.length - 1] !== me) return;
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      const at = document.activeElement;
      if (!items.length) {
        e.preventDefault();
        panel.focus();
      } else if (!panel.contains(at)) {
        e.preventDefault();
        items[0].focus();
      } else if (e.shiftKey && (at === items[0] || at === panel)) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && at === items[items.length - 1]) {
        e.preventDefault();
        items[0].focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      layers.splice(layers.indexOf(me), 1);
      if (back?.isConnected) back.focus();
    };
  }, [ref]);
}

/** A panel from the right (a bottom sheet on phones), for one record's details. */
export function Drawer({ title, kicker, onClose, children, footer }: { title: string; kicker?: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, onClose);
  return (
    <div className="adm-layer" onClick={onClose}>
      <div ref={ref} className="adm-drawer" role="dialog" aria-modal aria-labelledby={id} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="adm-drawer-head">
          <div className="min-w-0">
            {kicker && <p className="adm-kicker">{kicker}</p>}
            <h2 id={id} className="adm-drawer-title">
              {title}
            </h2>
          </div>
          <button type="button" className="adm-icon-btn" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="adm-drawer-body">{children}</div>
        {footer && <div className="adm-drawer-foot">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Asks before an action that matters, and why: the reason goes in the audit
 * log (and, where it says so, to the user).
 */
export function Confirm({
  title,
  body,
  confirm,
  tone = "ember",
  reason,
  reasons,
  onConfirm,
  onClose,
}: {
  title: string;
  body?: ReactNode;
  confirm: string;
  tone?: "ember" | "bad";
  /** Ask for a reason: its label. */
  reason?: string;
  /** Quick picks for the reason. */
  reasons?: string[];
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [why, setWhy] = useState(reasons?.[0] ?? "");
  const id = useId();
  const ref = useRef<HTMLFormElement>(null);
  useLayer(ref, onClose);
  const ok = !reason || why.trim().length > 0;
  return (
    <div className="adm-layer is-center" onClick={onClose}>
      <form
        ref={ref}
        tabIndex={-1}
        className="adm-confirm"
        role="alertdialog"
        aria-modal
        aria-labelledby={id}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onConfirm(why.trim());
          onClose();
        }}
      >
        <h2 id={id} className="font-display text-xl font-bold tracking-tight">
          {title}
        </h2>
        {body && <div className="mt-1 text-sm text-ink-soft">{body}</div>}
        {reason && (
          <div className="mt-4 flex flex-col gap-2">
            <span className="adm-label">{reason}</span>
            {reasons && (
              <div className="adm-chips is-small">
                {reasons.map((r) => (
                  <button key={r} type="button" className="adm-chip" aria-pressed={why === r} onClick={() => setWhy(r)}>
                    {r}
                  </button>
                ))}
              </div>
            )}
            <textarea className="adm-input" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Write a reason" />
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="adm-btn is-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={`adm-btn ${tone === "bad" ? "is-bad" : "is-ember"}`} disabled={!ok} autoFocus={!reason}>
            {confirm}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------ Toasts */

const TOAST = "pinnly-admin-toast";

/** A short "done" message at the bottom of the screen, or what went wrong. */
export const toast = (text: string, bad = false) => window.dispatchEvent(new CustomEvent(TOAST, { detail: { text, bad } }));

export function Toasts() {
  const [list, setList] = useState<{ id: number; text: string; bad: boolean }[]>([]);
  useEffect(() => {
    let n = 0;
    const add = (e: Event) => {
      const id = ++n;
      setList((l) => [...l.slice(-2), { id, ...(e as CustomEvent<{ text: string; bad: boolean }>).detail }]);
      window.setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), (e as CustomEvent<{ bad: boolean }>).detail.bad ? 6000 : 3200);
    };
    window.addEventListener(TOAST, add);
    return () => window.removeEventListener(TOAST, add);
  }, []);
  return (
    <div className="adm-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <p key={t.id} className="adm-toast">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mr-1.5 inline-block align-[-2px]">
            <path d={t.bad ? "M12 6v7M12 17.5v.01" : "M5 12.5l4.5 4.5L19 7.5"} />
          </svg>
          {t.text}
        </p>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------ Charts */

/**
 * Bars over time, with a label under every few and the value on hover.
 * Keep to one series; label the axis in the card title.
 */
export function Bars({ data, format = String, every = 1, height = 140 }: { data: { label: string; value: number }[]; format?: (n: number) => string; every?: number; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="adm-bars" style={{ height }}>
      {data.map((d, i) => {
        // Count from the newest bar, so the last one ("Today") always gets its label.
        const shown = (data.length - 1 - i) % every === 0;
        return (
          <div key={d.label + i} className="adm-bar" title={`${d.label}: ${format(d.value)}`}>
            <span className="adm-bar-fill" style={{ height: `${(d.value / max) * 100}%` }} />
            <span className="adm-bar-label" aria-hidden={!shown}>
              {shown ? d.label : ""}
            </span>
            <span className="sr-only">
              {d.label}: {format(d.value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** A tiny line of the trend, for a stat card. */
export function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg className="adm-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} />
    </svg>
  );
}

/** Parts of a whole, as one bar split in segments, with a legend. */
export function Split({ parts, format = String }: { parts: { label: string; value: number; tone?: Tone }[]; format?: (n: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div>
      <div className="adm-split" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(", ")}>
        {parts.map((p) => (
          <span key={p.label} className={`is-${p.tone ?? "muted"}`} style={{ width: `${(p.value / total) * 100}%` }} />
        ))}
      </div>
      <ul className="adm-legend">
        {parts.map((p) => (
          <li key={p.label}>
            <i className={`is-${p.tone ?? "muted"}`} aria-hidden />
            {p.label} <b>{format(p.value)}</b> <span>{Math.round((p.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
