"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ADMIN_ACCOUNT, ADMIN_IDLE_MS, type AdminSession } from "./session";
import { logOnly, useAdminState, type AuditEntry } from "./store";
import { Badge, Card, Chips, Empty, PageHead, SearchBox, toast, type Tone } from "./ui";
import "./audit.css";
import { session } from "../storage";

/*
 * The audit log: everything the admin did, newest first, grouped by day.
 * Read only by design: no edit, no clear. Filter by area, search, and
 * export what's shown as a CSV for safekeeping.
 */

type Area = AuditEntry["area"];
type Filter = "all" | Area;

const AREAS: { value: Area; label: string; tone: Tone }[] = [
  { value: "users", label: "Users", tone: "info" },
  { value: "reports", label: "Reports", tone: "bad" },
  { value: "content", label: "Content", tone: "warn" },
  { value: "feedback", label: "Feedback", tone: "ok" },
  { value: "income", label: "Income", tone: "ember" },
  { value: "site", label: "Site", tone: "muted" },
  { value: "session", label: "Session", tone: "muted" },
];

const areaOf = (a: Area) => AREAS.find((x) => x.value === a) ?? AREAS[0];

/** How many entries to show before "Show older". */
const PAGE = 60;

const DAY = 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------ Clock */

// The current minute, so "Today" and "for 12 min" stay right while the page is open.
const subscribeMinute = (fn: () => void) => {
  const t = window.setInterval(fn, 30_000);
  return () => window.clearInterval(t);
};
const useMinute = () =>
  useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / 60_000),
    () => 0,
  );

const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Local time for the CSV, in a shape spreadsheets read as a date. */
const stampOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hhmm(ms)}:${pad(d.getSeconds())}`;
};

const fullDate = (ms: number) =>
  new Date(ms).toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

function dayLabel(dayStart: number, today: number) {
  if (dayStart === today) return "Today";
  if (dayStart === startOfDay(today - DAY / 2)) return "Yesterday";
  const d = new Date(dayStart);
  const sameYear = d.getFullYear() === new Date(today).getFullYear();
  return d.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "4 min", "2 h 5 min". */
function span(ms: number) {
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

/* ------------------------------------------------------------ Session */

// This tab's admin session, read as-is (reading through adminSession() would count as activity).
const SESSION_KEY = "pinnly:admin-session";
const noSubscribe = () => () => {};
function useSessionSince(): number | null {
  const raw = useSyncExternalStore(
    noSubscribe,
    () => session.get(SESSION_KEY),
    () => null,
  );
  return useMemo(() => {
    try {
      const s = raw ? (JSON.parse(raw) as Partial<AdminSession>) : null;
      return typeof s?.since === "number" ? s.since : null;
    } catch {
      return null;
    }
  }, [raw]);
}

/* ------------------------------------------------------------ CSV */

function csvCell(v: string) {
  // Keep spreadsheet apps from running a cell as a formula (a plain "@user" is fine).
  const safe = /^[=+\-@\t\r]/.test(v) && !/^@[\w.]+$/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function downloadCsv(rows: AuditEntry[], name: string) {
  const head = ["When (local time)", "Area", "Action", "Target", "Detail"];
  const lines = rows.map((e) => [stampOf(e.at), areaOf(e.area).label, e.action, e.target, e.detail ?? ""].map(csvCell).join(","));
  // The BOM lets spreadsheet apps read the ₱ and accents right.
  const blob = new Blob(["\uFEFF" + [head.join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------ Page */

export function Audit() {
  const { audit } = useAdminState();
  const minute = useMinute();
  const [area, setArea] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);

  const now = minute * 60_000;
  const today = startOfDay(now);

  // Newest first, whatever order they were stored in.
  const all = useMemo(() => [...audit].sort((a, b) => b.at - a.at), [audit]);

  // Search first, so the chip counts say what each area holds for this search.
  const searched = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return all;
    return all.filter((e) => {
      const hay = `${e.action} ${e.target} ${e.detail ?? ""} ${areaOf(e.area).label}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [all, q]);

  const rows = useMemo(() => (area === "all" ? searched : searched.filter((e) => e.area === area)), [searched, area]);

  const counts = useMemo(() => {
    const c: Partial<Record<Area, number>> = {};
    for (const e of searched) c[e.area] = (c[e.area] ?? 0) + 1;
    return c;
  }, [searched]);

  // The shown entries, by day.
  const days = useMemo(() => {
    const out: { day: number; entries: AuditEntry[] }[] = [];
    for (const e of rows.slice(0, shown)) {
      const day = startOfDay(e.at);
      const last = out[out.length - 1];
      if (last && last.day === day) last.entries.push(e);
      else out.push({ day, entries: [e] });
    }
    return out;
  }, [rows, shown]);

  const filtered = area !== "all" || q.trim() !== "";
  const todayCount = all.filter((e) => e.at >= today).length;
  const weekCount = all.filter((e) => e.at >= today - 6 * DAY).length;

  const exportCsv = () => {
    if (!rows.length) return;
    const stamp = new Date();
    downloadCsv(rows, `pinnly-audit-${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())}.csv`);
    const scope = [area !== "all" && `area ${areaOf(area).label}`, q.trim() && `search "${q.trim()}"`].filter(Boolean).join(", ");
    logOnly({
      action: "Exported audit log",
      target: "audit log",
      detail: `${rows.length} ${rows.length === 1 ? "entry" : "entries"} as CSV${scope ? ` (${scope})` : ""}`,
      area: "site",
    });
    toast(`Exported ${rows.length} ${rows.length === 1 ? "entry" : "entries"}`);
  };

  const pick = (v: Filter) => {
    setArea(v);
    setShown(PAGE);
  };

  return (
    <>
      <PageHead
        kicker="Site"
        title="Audit log"
        sub="Everything done on the admin side, in order, so nothing happens without a trace."
        actions={
          <button type="button" className="adm-btn is-quiet" onClick={exportCsv} disabled={!rows.length}>
            <svg className="adm-audit-ico" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />
            </svg>
            Export CSV
          </button>
        }
      />

      <div className="adm-audit-layout">
        <div className="adm-audit-main">
          <div className="adm-audit-tally" aria-label="Log totals">
            <span>
              <b>{all.length}</b> logged
            </span>
            <span>
              <b>{todayCount}</b> today
            </span>
            <span>
              <b>{weekCount}</b> last 7 days
            </span>
          </div>

          <Card>
            <div className="adm-toolbar">
              <SearchBox
                value={q}
                onChange={(v) => {
                  setQ(v);
                  setShown(PAGE);
                }}
                placeholder="Search action, target or detail"
                label="Search the audit log"
              />
            </div>
            <Chips<Filter>
              label="Filter by area"
              value={area}
              onChange={pick}
              options={[{ value: "all", label: "All", count: searched.length }, ...AREAS.map((a) => ({ value: a.value, label: a.label, count: counts[a.value] ?? 0 }))]}
            />

            {!all.length ? (
              <Empty title="Nothing logged yet">
                Every action you take here, like a ban, a refund, a reply or a price change, will be listed with what was done, to whom, why and when.
              </Empty>
            ) : !rows.length ? (
              <Empty title="No matches">
                {q.trim()
                  ? area === "all"
                    ? "Nothing in the log fits that search."
                    : `Nothing in ${areaOf(area).label} fits that search.`
                  : `Nothing logged in ${area === "all" ? "the log" : areaOf(area).label} yet.`}{" "}
                <button
                  type="button"
                  className="adm-audit-link"
                  onClick={() => {
                    setQ("");
                    pick("all");
                  }}
                >
                  Clear filters
                </button>
              </Empty>
            ) : (
              <>
                {filtered && (
                  <p className="adm-audit-found" role="status">
                    {rows.length} of {all.length} {all.length === 1 ? "entry" : "entries"}
                  </p>
                )}
                {days.map((g) => (
                  <section key={g.day} className="adm-audit-day" aria-label={dayLabel(g.day, today)}>
                    <h2 className="adm-audit-day-head">
                      <span>{dayLabel(g.day, today)}</span>
                      <small>
                        {g.entries.length} {g.entries.length === 1 ? "action" : "actions"}
                      </small>
                    </h2>
                    <ol className="adm-audit-list">
                      {g.entries.map((e) => (
                        <Row key={e.id} e={e} />
                      ))}
                    </ol>
                  </section>
                ))}
                {rows.length > shown && (
                  <div className="adm-audit-more">
                    <button type="button" className="adm-btn is-quiet is-small" onClick={() => setShown((n) => n + PAGE)}>
                      Show older ({rows.length - shown} more)
                    </button>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>

        <aside className="adm-audit-side">
          <SessionCard all={all} now={now} today={today} />
          <p className="adm-audit-lock">
            <svg className="adm-audit-ico" viewBox="0 0 24 24" aria-hidden>
              <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
              <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
            </svg>
            <span>The log can&apos;t be edited or cleared from here, by design. This device keeps the last 500 actions.</span>
          </p>
        </aside>
      </div>
    </>
  );
}

/* ------------------------------------------------------------ Parts */

function Row({ e }: { e: AuditEntry }) {
  const a = areaOf(e.area);
  // "@user" or "@user · ref": link the account, keep the rest as text.
  const m = /^@([\w.]+)([\s\S]*)$/.exec(e.target.trim());
  const user = m?.[1];
  const rest = m?.[2] ?? "";
  // A report decision links back to that report.
  const report = !user && e.area === "reports" ? /\breport (r\d+)\b/.exec(e.target)?.[1] : undefined;
  return (
    <li className="adm-audit-row">
      <time className="adm-audit-time" dateTime={new Date(e.at).toISOString()} title={fullDate(e.at)}>
        {hhmm(e.at)}
      </time>
      <span className={`adm-audit-dot is-${a.tone}`} aria-hidden />
      <div className="adm-audit-body">
        <p className="adm-audit-what">
          <Badge tone={a.tone}>{a.label}</Badge>
          <b>{e.action}</b>
          {e.target && (
            <span className="adm-audit-target">
              {user ? (
                <>
                  <Link href={`/admin/users?u=${encodeURIComponent(user)}`}>@{user}</Link>
                  {rest}
                </>
              ) : report ? (
                <Link href={`/admin/reports?r=${encodeURIComponent(report)}`}>{e.target}</Link>
              ) : (
                e.target
              )}
            </span>
          )}
        </p>
        {e.detail && <p className="adm-audit-detail">&ldquo;{e.detail}&rdquo;</p>}
      </div>
    </li>
  );
}

function SessionCard({ all, now, today }: { all: AuditEntry[]; now: number; today: number }) {
  const since = useSessionSince();
  const signIns = useMemo(() => all.filter((e) => e.area === "session" && e.action === "Signed in").slice(0, 5), [all]);
  return (
    <Card title="Your admin session" aside={<Badge tone="ok">Signed in</Badge>}>
      <dl className="adm-dl">
        <dt>Account</dt>
        <dd>@{ADMIN_ACCOUNT.username}</dd>
        <dt>Signed in since</dt>
        <dd>{since ? (since >= today ? `Today, ${hhmm(since)}` : fullDate(since)) : "—"}</dd>
        {since && now > 0 && (
          <>
            <dt>Open for</dt>
            <dd>{span(now - since)}</dd>
          </>
        )}
        <dt>Idle timeout</dt>
        <dd>{Math.round(ADMIN_IDLE_MS / 60_000)} minutes</dd>
        <dt>Two-step code</dt>
        <dd>
          <Badge tone="ok">On</Badge>
        </dd>
      </dl>

      <h3 className="adm-label adm-audit-side-head">Last sign-ins</h3>
      {signIns.length ? (
        <ol className="adm-audit-signins">
          {signIns.map((e) => (
            <li key={e.id}>
              <time dateTime={new Date(e.at).toISOString()}>{fullDate(e.at)}</time>
              {since && Math.abs(e.at - since) < 10_000 && <Badge tone="info">This one</Badge>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-soft">No sign-ins logged on this device yet.</p>
      )}
    </Card>
  );
}
