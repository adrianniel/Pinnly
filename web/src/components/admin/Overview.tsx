"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import { agoMs, peso } from "./data";
import { toToday, useLive, type LiveFeedback, type LogEntry, type Product, type Today } from "./live";
import { Badge, Bars, Card, Empty, Loading, PageHead, Spark, Split, Stat, type Tone } from "./ui";
import "./overview.css";

/*
 * The admin's home: today at a glance. The numbers up top, a short to-do
 * list built from what's waiting (it empties as the other screens get
 * things done), sign-ups and income for the last 30 days, and the last few
 * things the team did.
 */

/** How many to-dos show before "Show all". */
const FIRST_TODOS = 6;

/** Percent change, or nothing when there's no "before" to compare with. */
const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : undefined);

/** Midnight, that many days before today. Counted by the calendar, so a day is a day even when the clocks change. */
const dayStart = (now: number, daysAgo: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
};

/** A total for each of the last n days, oldest first; today is the last. */
function perDay<T>(list: T[], n: number, now: number, at: (x: T) => number, value: (x: T) => number = () => 1) {
  const starts = Array.from({ length: n }, (_, i) => dayStart(now, n - 1 - i));
  const out = starts.map(() => 0);
  for (const x of list) {
    const d = starts.findLastIndex((start) => at(x) >= start);
    if (d >= 0) out[d] += value(x);
  }
  return out;
}

const dayLabel = (now: number, daysAgo: number) =>
  daysAgo === 0 ? "Today" : new Date(dayStart(now, daysAgo)).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const greeting = (hour: number) => (hour < 5 ? "Up late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");

const AREA: Record<LogEntry["area"], { label: string; tone: Tone }> = {
  users: { label: "Users", tone: "info" },
  reports: { label: "Reports", tone: "bad" },
  feedback: { label: "Feedback", tone: "ok" },
  content: { label: "Content", tone: "warn" },
  income: { label: "Income", tone: "ember" },
  site: { label: "Site", tone: "muted" },
  session: { label: "Sign-in", tone: "muted" },
};

const KIND_LABEL: Record<LiveFeedback["kind"], string> = { problem: "Problem", suggestion: "Idea", other: "Other" };

type Todo = { key: string; tone: Tone; tag: string; title: ReactNode; sub: ReactNode; href: string; cta: string };

export function Overview() {
  const { data, error, load } = useLive("/overview", toToday);
  return data ? <Page data={data} /> : <Loading error={error} onRetry={load} />;
}

function Page({ data }: { data: Today }) {
  // Fixed for this visit, so every number below agrees on "now".
  const [now] = useState(() => Date.now());
  const { users, counts, open: openReports, escalated, sales, recent, watch: watchList } = data;

  /* ---------------------------------------------------------- Numbers */

  // This month so far, against the same days of last month (a fair match mid-month).
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const lastStart = new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime();
  const between = (from: number, until: number) => sales.reduce((n, p) => (p.at >= from && p.at < until ? n + p.amount : n), 0);
  const month = { current: between(start, Infinity), before: between(lastStart, Math.min(start, lastStart + (now - start))), name: today.toLocaleDateString("en-US", { month: "long" }) };

  const spark = perDay(sales, 14, now, (p) => p.at, (p) => p.amount);
  // Problems first, then the oldest.
  const newFeedback = [...data.feedback].sort((a, b) => Number(b.kind === "problem") - Number(a.kind === "problem") || a.at - b.at);

  /* ---------------------------------------------------------- Needs you */

  const todos: Todo[] = [];
  if (data.maintenance)
    todos.push({ key: "maint", tone: "warn", tag: "Site", title: "The site is in maintenance mode", sub: "Everyone but you sees “back soon”.", href: "/admin/settings", cta: "Settings" });
  if (!data.signupsOpen)
    todos.push({ key: "signups", tone: "warn", tag: "Site", title: "Sign-ups are paused", sub: "New people can't make an account.", href: "/admin/settings", cta: "Settings" });
  if (counts.held)
    todos.push({
      key: "held",
      tone: "warn",
      tag: "Held",
      title: `${counts.held} ${counts.held === 1 ? "note is" : "notes are"} waiting for your OK`,
      sub: "They have a blocked word, so they aren't on the wall yet.",
      href: "/admin/content?filter=held",
      cta: "Check",
    });
  if (counts.payments)
    todos.push({
      key: "payments",
      tone: "bad",
      tag: "Money",
      title: `${counts.payments} ${counts.payments === 1 ? "payment needs" : "payments need"} a look`,
      sub: "Paid but not given, or a refund that didn't go through.",
      href: "/admin/income?filter=trouble",
      cta: "Check",
    });
  for (const r of openReports)
    todos.push({
      key: `r-${r.id}`,
      tone: "bad",
      tag: "Report",
      title: r.reason,
      sub: (
        <>
          <q>{r.message}</q> · on @{r.wall}&apos;s wall · {agoMs(r.at)}
          {r.alsoReported > 0 && ` · ${r.alsoReported} more reported it`}
        </>
      ),
      href: `/admin/reports?r=${encodeURIComponent(r.id)}`,
      cta: "Review",
    });
  for (const r of escalated)
    todos.push({
      key: `e-${r.id}`,
      tone: "ember",
      tag: "Escalated",
      title: `${r.reason}: waiting on your call`,
      sub: (
        <>
          <q>{r.message}</q> · {agoMs(r.at)}
        </>
      ),
      href: `/admin/reports?r=${encodeURIComponent(r.id)}`,
      cta: "Decide",
    });
  for (const f of newFeedback)
    todos.push({
      key: `f-${f.id}`,
      tone: f.kind === "problem" ? "warn" : "info",
      tag: KIND_LABEL[f.kind] ?? "Other",
      title: f.message,
      sub: `From ${f.from ? `@${f.from.username}` : "a deleted account"} · ${agoMs(f.at)}${f.mayReply ? " · OK to write back" : ""}`,
      href: `/admin/feedback?f=${encodeURIComponent(f.id)}`,
      cta: "Read",
    });
  for (const u of watchList)
    todos.push({
      key: `u-${u.username}`,
      tone: "warn",
      tag: "Watch",
      title: `${u.name} has ${u.reports} reports against their notes`,
      sub: `@${u.username} · still active`,
      href: `/admin/users?u=${encodeURIComponent(u.username)}`,
      cta: "Open",
    });

  // Only the first of each kind are sent: the rest are on their own pages.
  const waiting = todos.length + (counts.open - openReports.length) + (counts.escalated - escalated.length) + (counts.feedback - newFeedback.length);

  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? todos : todos.slice(0, FIRST_TODOS);

  /* ---------------------------------------------------------- Charts */

  const signups = perDay(data.signups, 30, now, (at) => at);
  const income = perDay(sales, 30, now, (p) => p.at, (p) => p.amount);
  const signupBars = signups.map((value, i) => ({ label: dayLabel(now, 29 - i), value }));
  const incomeBars = income.map((value, i) => ({ label: dayLabel(now, 29 - i), value }));
  const last30 = sales.filter((p) => p.at >= dayStart(now, 29));
  const byProduct = (product: Product) => last30.filter((p) => p.product === product).reduce((s, p) => s + p.amount, 0);
  const signups30 = signups.reduce((s, n) => s + n, 0);
  const income30 = income.reduce((s, n) => s + n, 0);

  const date = new Date(now);

  return (
    <div className="adm-ov">
      <PageHead
        kicker={date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
        title={greeting(date.getHours())}
        sub={
          <>
            Here&apos;s Pinnly today.{" "}
            {waiting > 0 ? (
              <>
                <b className="text-ink">
                  {waiting} {waiting === 1 ? "thing needs" : "things need"} you
                </b>
                .
              </>
            ) : (
              "Nothing is waiting on you."
            )}
          </>
        }
      />

      {/* Numbers */}
      <div className="adm-grid is-stats">
        <Stat label="Users" value={users.total.toLocaleString("en-US")} delta={change(users.week, users.before)} hint={`${users.week} new this week`} tone="info" />
        <Stat label="On today" value={users.on.toLocaleString("en-US")} hint="Used Pinnly in about the last day" tone="ok" />
        <Stat
          label={`Income, ${month.name}`}
          value={peso(month.current)}
          delta={change(month.current, month.before)}
          hint={
            <>
              vs same days last month
              <Spark values={spark} />
            </>
          }
          tone="ember"
        />
        <Stat
          label="Open reports"
          value={counts.open}
          hint={counts.escalated ? `${counts.escalated} escalated` : counts.open ? "Oldest first in Reports" : "All handled"}
          tone={counts.open > 0 ? "bad" : "ok"}
        />
        <Stat label="New feedback" value={counts.feedback} hint={counts.feedback ? `${counts.problems} about problems` : "Nothing new"} tone={counts.feedback ? "warn" : undefined} />
        <Stat label="Paying users" value={users.paying} hint={`${users.total ? Math.round((users.paying / users.total) * 100) : 0}% of all users`} />
      </div>

      {/* To-do and activity */}
      <div className="adm-grid adm-ov-main">
        <Card title="Needs you" aside={waiting > 0 && <Badge tone="bad">{waiting} to do</Badge>}>
          {todos.length === 0 ? (
            <Empty title="All clear">Reports, feedback and flagged accounts are all handled. Nice work.</Empty>
          ) : (
            <>
              <ol className="adm-ov-todos">
                {shown.map((t) => (
                  <li key={t.key} className={`adm-ov-todo is-${t.tone}`}>
                    <Badge tone={t.tone}>{t.tag}</Badge>
                    <div className="adm-ov-todo-text">
                      <p className="adm-ov-todo-title">{t.title}</p>
                      <p className="adm-ov-todo-sub">{t.sub}</p>
                    </div>
                    <Link href={t.href} className="adm-btn is-small is-quiet adm-ov-todo-go">
                      {t.cta}
                      <Arrow />
                    </Link>
                  </li>
                ))}
              </ol>
              {todos.length > FIRST_TODOS && (
                <button type="button" className="adm-btn is-quiet is-small mt-3 w-full" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : `Show all ${todos.length}`}
                </button>
              )}
            </>
          )}
        </Card>

        <Card
          title="Recent activity"
          aside={
            <Link href="/admin/audit" className="adm-ov-more">
              See all <Arrow />
            </Link>
          }
        >
          {recent.length === 0 ? (
            <Empty title="Nothing yet">What the team does here (bans, removals, refunds, changes) shows up in this list.</Empty>
          ) : (
            <ul className="adm-ov-feed">
              {recent.map((e) => {
                // Older saved entries may carry an area this list doesn't know.
                const area = AREA[e.area] ?? AREA.site;
                return (
                  <li key={e.id}>
                    <span className={`adm-ov-dot is-${area.tone}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="adm-ov-feed-line">
                        <b>{e.action}</b> <span>{e.target}</span>
                      </p>
                      {e.detail && <p className="adm-ov-feed-detail">{e.detail}</p>}
                    </div>
                    <div className="adm-ov-feed-meta">
                      <span className="adm-label">{area.label}</span>
                      <time dateTime={new Date(e.at).toISOString()}>{agoMs(e.at)}</time>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Charts */}
      <div className="adm-grid is-2">
        <Card title="Sign-ups per day" aside={<span className="adm-label">{signups30} in 30 days</span>}>
          <Bars data={signupBars} every={5} />
        </Card>
        <Card title="Income per day" aside={<span className="adm-label">{peso(income30)} in 30 days</span>}>
          <Bars data={incomeBars} every={5} format={peso} />
          <div className="adm-ov-split">
            <p className="adm-label mb-2">By product, last 30 days</p>
            <Split
              parts={[
                { label: "Wall+ extensions", value: byProduct("extension"), tone: "ember" },
                { label: "Reveals", value: byProduct("reveal"), tone: "muted" },
              ]}
              format={peso}
            />
          </div>
        </Card>
      </div>

      {/* Quick links */}
      <nav aria-label="Quick links" className="adm-ov-links">
        <QuickLink href="/admin/users" title="Users" sub={`${users.total.toLocaleString("en-US")} people, ${watchList.length} to watch`} icon={<UsersIcon />} />
        <QuickLink href="/admin/reports" title="Reports" sub={counts.open ? `${counts.open} open` : "None open"} icon={<FlagIcon />} />
        <QuickLink href="/admin/income" title="Income" sub={`${peso(month.current)} in ${month.name}`} icon={<PesoIcon />} />
        <QuickLink href="/admin/settings" title="Settings" sub="Prices, rewards, safety" icon={<SlidersIcon />} />
      </nav>
    </div>
  );
}

function QuickLink({ href, title, sub, icon }: { href: string; title: string; sub: string; icon: ReactNode }) {
  return (
    <Link href={href} className="adm-ov-link">
      <span className="adm-ov-link-icon">{icon}</span>
      <span className="min-w-0 flex-1">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <Arrow />
    </Link>
  );
}

/* ------------------------------------------------------------ Icons (line, 24 grid) */

const Arrow = () => (
  <svg viewBox="0 0 24 24" className="adm-ov-arrow" aria-hidden>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

const UsersIcon = () => (
  <svg viewBox="0 0 24 24" className="adm-icon" aria-hidden>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.9.7 3.1 2.4 3.5 5.2" />
  </svg>
);

const FlagIcon = () => (
  <svg viewBox="0 0 24 24" className="adm-icon" aria-hidden>
    <path d="M5 21V4M5 4h12l-2.5 4.5L17 13H5" />
  </svg>
);

const PesoIcon = () => (
  <svg viewBox="0 0 24 24" className="adm-icon" aria-hidden>
    <path d="M9 19V5h4a4 4 0 0 1 0 8H9M6 8.5h12M6 11h12" />
  </svg>
);

const SlidersIcon = () => (
  <svg viewBox="0 0 24 24" className="adm-icon" aria-hidden>
    <path d="M4 7h9M19 7h1M4 17h3M11 17h9" />
    <circle cx="16" cy="7" r="2.5" />
    <circle cx="9" cy="17" r="2.5" />
  </svg>
);
