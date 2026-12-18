"use client";

import "./reports.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { REPORTS, agoHours, agoMs, userBy, type AdminUser, type Report, type ReportReason, type ReportStatus, type UserStatus } from "./data";
import { ADMIN_ACCOUNT } from "./session";
import { act, useAdminState, withUser, type AdminState, type AuditEntry, type UserOverride } from "./store";
import { Badge, Card, Chips, Confirm, Empty, PageHead, Person, SearchBox, Stat, StatusBadge, toast, useUsers, type Tone } from "./ui";

/*
 * Reports: the queue of notes people flagged. Open ones come first, the most
 * urgent on top (what it's about, how many flagged it, how long it waited).
 * The admin sees who really pinned a note, even an anonymous one. Every call
 * is logged with its reason, can be undone, and brings up the next report.
 */

type Filter = ReportStatus | "all";
type Kind = "remove" | "warn" | "suspend" | "ban" | "dismiss" | "escalate";
type Level = "High" | "Medium" | "Low";

const DAY = 86400_000;

/* ------------------------------------------------------------ Priority */

const SEVERITY: Record<ReportReason, number> = {
  "It shares someone's private info": 34,
  "It's hurtful or bullying": 24,
  "It's spam": 10,
  "Something else": 8,
};

const SHORT: Record<ReportReason, string> = {
  "It shares someone's private info": "Private info",
  "It's hurtful or bullying": "Bullying",
  "It's spam": "Spam",
  "Something else": "Something else",
};

/** How urgent: what it's about, how many flagged it, and how long it has waited (counts up to 3 days). */
function priority(r: Report): { score: number; level: Level } {
  const score = SEVERITY[r.reason] + r.alsoReported * 5 + (Math.min(r.at, 72) / 72) * 10;
  return { score, level: score >= 34 ? "High" : score >= 20 ? "Medium" : "Low" };
}

const LEVEL_TONE: Record<Level, Tone> = { High: "bad", Medium: "warn", Low: "muted" };
const STATUS_TONE: Record<ReportStatus, Tone> = { open: "info", escalated: "warn", removed: "bad", dismissed: "muted" };
/** Open first, then escalated, then the closed ones. */
const RANK: Record<ReportStatus, number> = { open: 0, escalated: 1, removed: 2, dismissed: 2 };

const canAct = (s: ReportStatus) => s === "open" || s === "escalated";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const handledToday = (at: number) => Date.now() - at < DAY;
/** "3h", "2d", or "a moment" for how long something has waited. */
const waited = (h: number) => (h < 1 / 60 ? "a moment" : agoHours(h).replace(" ago", ""));
/** Log entries that aren't a decision on the report. */
const NOT_A_CALL = new Set(["Undid", "Reopened report"]);

/* ------------------------------------------------------------ Decisions */

const REMOVE_WHY = ["Bullying or hurtful", "Shares private info", "Spam or a scam link", "Breaks the rules"];
const REMOVE_PICK: Record<ReportReason, string> = {
  "It shares someone's private info": "Shares private info",
  "It's hurtful or bullying": "Bullying or hurtful",
  "It's spam": "Spam or a scam link",
  "Something else": "Breaks the rules",
};
/** Removal reasons, the report's own first (Confirm picks the first). */
const removeWhy = (list: Report[]) => {
  const first = list.length === 1 ? REMOVE_PICK[list[0].reason] : "Breaks the rules";
  return [first, ...REMOVE_WHY.filter((w) => w !== first)];
};
const DISMISS_WHY = ["Doesn't break the rules", "Duplicate", "Not enough to act on"];
const ESCALATE_WHY = ["Needs a second look", "Could be a real threat", "Unsure of the context"];

const KINDS: Record<Kind, { status: ReportStatus; user?: UserStatus; action: string; done: string }> = {
  remove: { status: "removed", action: "Removed note", done: "Note removed" },
  warn: { status: "removed", user: "warned", action: "Removed note, warned sender", done: "Note removed, sender warned" },
  suspend: { status: "removed", user: "suspended", action: "Removed note, suspended sender 7 days", done: "Note removed, sender suspended for 7 days" },
  ban: { status: "removed", user: "banned", action: "Removed note, banned sender", done: "Note removed, sender banned" },
  dismiss: { status: "dismissed", action: "Dismissed report", done: "Report dismissed" },
  escalate: { status: "escalated", action: "Escalated report", done: "Escalated for a second look" },
};

/** What the sender is told (kept with their account until messages go out for real). */
const MESSAGE: Partial<Record<UserStatus, (why: string) => string>> = {
  warned: (why) => `A note you pinned was removed (${why}). Please keep Pinnly kind: next time it may lead to a suspension.`,
  suspended: (why) => `A note you pinned was removed (${why}). Your account is suspended for 7 days.`,
  banned: (why) => `A note you pinned was removed (${why}). Your account is banned.`,
};

const target = (r: Report) => `note ${r.noteId} · report ${r.id}`;

/** Make one call on one report: status, the note, and the sender, in one logged act. */
function decide(kind: Kind, r: Report, why: string, senderStatus: UserStatus) {
  const k = KINDS[kind];
  const to = k.user;
  const now = Date.now();
  // A warning never softens a suspension or a ban: say so in the log.
  const kept = to === "warned" && senderStatus !== "active" && senderStatus !== "warned";
  const did = to === "suspended" ? "suspended 7 days" : kept ? `warned (stays ${senderStatus})` : to;
  act(
    (s) => {
      let next: AdminState = { ...s, reports: { ...s.reports, [r.id]: k.status } };
      if (k.status === "removed" && !next.hiddenNotes.includes(r.noteId)) next = { ...next, hiddenNotes: [...next.hiddenNotes, r.noteId] };
      if (to)
        next = withUser(next, r.sender, (u) => ({
          ...u,
          // A warning never softens a suspension or a ban.
          status: to === "warned" && senderStatus !== "active" ? u.status : to,
          until: to === "suspended" ? now + 7 * DAY : to === "banned" ? undefined : u.until,
          messages: [...(u.messages ?? []), { at: now, text: MESSAGE[to]!(why) }],
        }));
      return next;
    },
    { action: k.action, target: target(r), detail: to ? `${why} · @${r.sender} ${did}` : why, area: "reports" },
  );
}

/** Back in the queue; a removed note goes back on the wall. */
function reopen(r: Report, from: ReportStatus) {
  act(
    (s) => {
      // Another report on the same note still has it removed: it stays off the wall.
      const stillRemoved = REPORTS.some((o) => o.id !== r.id && o.noteId === r.noteId && (s.reports[o.id] ?? o.status) === "removed");
      return {
        ...s,
        reports: { ...s.reports, [r.id]: "open" },
        hiddenNotes: from === "removed" && !stillRemoved ? s.hiddenNotes.filter((n) => n !== r.noteId) : s.hiddenNotes,
      };
    },
    { action: "Reopened report", target: target(r), detail: from === "removed" ? "Back in the queue, note back on the wall" : `Back in the queue (was ${from})`, area: "reports" },
  );
}

/* ------------------------------------------------------------ Undo */

/** How things were before a call, to put them back exactly. */
type Snap = { id: string; noteId: string; status?: ReportStatus; hidden: boolean; sender: string; user?: UserOverride; touchedUser: boolean };
type Done = { label: string; snaps: Snap[] };

const snap = (s: AdminState, r: Report, touchedUser: boolean): Snap => ({
  id: r.id,
  noteId: r.noteId,
  status: s.reports[r.id],
  hidden: s.hiddenNotes.includes(r.noteId),
  sender: r.sender,
  user: s.users[r.sender],
  touchedUser,
});

function restore(s: AdminState, snaps: Snap[]): AdminState {
  return snaps.reduceRight((acc, sn) => {
    const reports = { ...acc.reports };
    if (sn.status) reports[sn.id] = sn.status;
    else delete reports[sn.id];
    const without = acc.hiddenNotes.filter((n) => n !== sn.noteId);
    const users = { ...acc.users };
    if (sn.touchedUser) {
      if (sn.user) users[sn.sender] = sn.user;
      else delete users[sn.sender];
    }
    return { ...acc, reports, hiddenNotes: sn.hidden ? [...without, sn.noteId] : without, users };
  }, s);
}

/* ------------------------------------------------------------ Screen */

export function Reports() {
  const params = useSearchParams();
  const state = useAdminState();
  const users = useUsers();
  // A link to one report (?r=r101) opens it wherever it sits.
  const linked = params.get("r");
  const linkedQ = params.get("q");
  // A link to one report or one person (?q=, from their profile) shows every status.
  const [filter, setFilter] = useState<Filter>(() => (linked || linkedQ ? "all" : "open"));
  const [q, setQ] = useState(() => linkedQ ?? "");
  const [activeId, setActiveId] = useState<string | null>(() => linked);
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ kind: Kind; ids: string[] } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  /** The report to bring into view after the next render. */
  const scrollTo = useRef<string | null>(null);

  // A new link while already on this page (from the log, say) opens that report too.
  const [seen, setSeen] = useState({ r: linked, q: linkedQ });
  if (seen.r !== linked || seen.q !== linkedQ) {
    setSeen({ r: linked, q: linkedQ });
    if (linkedQ !== seen.q) {
      setQ(linkedQ ?? "");
      if (linkedQ) setFilter("all");
    }
    if (linked && linked !== seen.r) {
      setFilter("all");
      setActiveId(linked);
    }
  }
  useEffect(() => {
    if (linked) scrollTo.current = linked;
  }, [linked]);

  const byName = new Map<string, AdminUser>(users.map((u) => [u.username, u]));
  const statusOf = (r: Report): ReportStatus => state.reports[r.id] ?? r.status;
  const senderStatus = (r: Report): UserStatus => byName.get(r.sender)?.status ?? "active";

  // The newest log entry for each report, for "who did what, when".
  const lastLog = useMemo(() => {
    const m = new Map<string, AuditEntry>();
    for (const e of state.audit) {
      if (e.area !== "reports") continue;
      for (const id of e.target.match(/\br\d+\b/g) ?? []) if (!m.has(id)) m.set(id, e);
    }
    return m;
  }, [state.audit]);

  const counts: Record<Filter, number> = { open: 0, escalated: 0, removed: 0, dismissed: 0, all: REPORTS.length };
  for (const r of REPORTS) counts[statusOf(r)]++;

  const needle = q.trim().toLowerCase().replace(/^@/, "");
  const visible = REPORTS.filter((r) => filter === "all" || statusOf(r) === filter)
    .filter((r) => {
      if (!needle) return true;
      const people = [r.sender, r.wall, r.reporter].flatMap((u) => [u, userBy(u)?.name ?? ""]);
      return [r.id, r.noteId, r.message, r.details ?? "", SHORT[r.reason], ...people].join(" ").toLowerCase().includes(needle);
    })
    .sort((a, b) => {
      const sa = statusOf(a);
      const sb = statusOf(b);
      if (RANK[sa] !== RANK[sb]) return RANK[sa] - RANK[sb];
      if (canAct(sa)) return priority(b).score - priority(a).score;
      return (lastLog.get(b.id)?.at ?? 0) - (lastLog.get(a.id)?.at ?? 0) || a.at - b.at;
    });

  const active = visible.find((r) => r.id === activeId) ?? visible[0];
  const selectable = visible.filter((r) => canAct(statusOf(r)));
  const chosen = selectable.filter((r) => selected.includes(r.id));
  const allChosen = selectable.length > 0 && chosen.length === selectable.length;

  const open = REPORTS.filter((r) => canAct(statusOf(r)));
  const high = open.filter((r) => priority(r).level === "High").length;
  const oldest = Math.max(0, ...REPORTS.filter((r) => statusOf(r) === "open").map((r) => r.at));
  // Reports whose latest call (not undone or reopened since) came in the last day.
  const handled = REPORTS.filter((r) => {
    const e = lastLog.get(r.id);
    return e && !NOT_A_CALL.has(e.action) && !canAct(statusOf(r)) && handledToday(e.at);
  }).length;

  const focus = (id: string | null) => {
    setActiveId(id);
    scrollTo.current = id;
  };

  /** The next report still to decide, after the ones just handled. */
  const nextAfter = (ids: string[]) => {
    const at = Math.max(...ids.map((id) => visible.findIndex((r) => r.id === id)));
    const left = visible.filter((r) => !ids.includes(r.id) && canAct(statusOf(r)));
    return (left.find((r) => visible.indexOf(r) > at) ?? left[0])?.id ?? null;
  };

  function run(kind: Kind, ids: string[], why: string) {
    const list = REPORTS.filter((r) => ids.includes(r.id));
    if (!list.length) return;
    const k = KINDS[kind];
    const snaps = list.map((r) => snap(state, r, !!k.user));
    // One log entry each, even in bulk.
    for (const r of list) decide(kind, r, why, senderStatus(r));
    const one = list.length === 1 ? list[0] : null;
    const verb = kind === "dismiss" ? "Dismissed" : kind === "escalate" ? "Escalated" : "Removed";
    setDone({ label: one ? `${k.action} · note ${one.noteId}` : `${verb} ${list.length} reports`, snaps });
    setSelected((s) => s.filter((id) => !ids.includes(id)));
    focus(nextAfter(ids));
    toast(one ? (k.user ? `${k.done.split(",")[0]}, @${one.sender} ${k.user === "suspended" ? "suspended for 7 days" : k.user}` : k.done) : kind === "dismiss" ? `Dismissed ${list.length} reports` : `Removed ${list.length} notes`);
  }

  function undoLast() {
    if (!done) return;
    const snaps = done.snaps;
    act((s) => restore(s, snaps), { action: "Undid", target: snaps.map((sn) => `report ${sn.id}`).join(", "), detail: done.label, area: "reports" });
    setDone(null);
    // Show it again where it is now.
    if (filter !== "all" && !snaps.some((sn) => (sn.status ?? REPORTS.find((r) => r.id === sn.id)?.status) === filter)) setFilter("all");
    focus(snaps[0].id);
    toast("Undone");
  }

  function back(r: Report) {
    const from = statusOf(r);
    reopen(r, from);
    setDone(null);
    focus(r.id);
    toast(from === "removed" ? "Reopened, note back on the wall" : "Back in the open queue");
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  // Bring the chosen report into view (after J/K, a decision, or a link).
  useEffect(() => {
    const id = scrollTo.current;
    if (!id) return;
    scrollTo.current = null;
    const el = document.getElementById(`report-${id}`);
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  });

  // Keys on a laptop: J/K move, R remove, D dismiss, E escalate, X select, U undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("textarea, select, [contenteditable='true'], input:not([type='checkbox']):not([type='radio'])")) return;
      // Something else is open on top (the menu, a drawer).
      if (document.querySelector(".adm-layer, .adm-frame.is-menu-open")) return;
      const key = e.key.toLowerCase();
      const i = active ? visible.indexOf(active) : -1;
      const live = active && canAct(statusOf(active));
      if (key === "j" && visible.length) focus(visible[Math.min(visible.length - 1, i + 1)].id);
      else if (key === "k" && visible.length) focus(visible[Math.max(0, i - 1)].id);
      else if (key === "r" && live) setDialog({ kind: "remove", ids: [active.id] });
      else if (key === "d" && live) setDialog({ kind: "dismiss", ids: [active.id] });
      else if (key === "e" && live && statusOf(active) === "open") setDialog({ kind: "escalate", ids: [active.id] });
      else if (key === "x" && live) toggle(active.id);
      else if (key === "u" && done) undoLast();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const empty =
    needle ? (
      <Empty title="No reports match">Try a name, an @username, or words from the note.</Empty>
    ) : filter === "open" ? (
      <Empty title="All clear">No reports are waiting. New ones show up here first.</Empty>
    ) : filter === "escalated" ? (
      <Empty title="Nothing escalated">Reports you mark for a second look wait here.</Empty>
    ) : (
      <Empty title={`No ${filter === "all" ? "" : filter + " "}reports`}>Reports you close show up here with who did it and when.</Empty>
    );

  const dialogList = dialog ? REPORTS.filter((r) => dialog.ids.includes(r.id)) : [];

  return (
    <div className="adm-reports">
      <PageHead kicker="People" title="Reports" sub="Notes people reported. You see who really pinned each one, even anonymous ones. Every call is logged." />

      <div className="adm-grid is-stats">
        <Stat label="Open" value={counts.open} tone="info" hint={counts.open ? `Oldest has waited ${waited(oldest)}` : "Nothing waiting"} />
        <Stat label="High priority" value={high} tone="bad" hint="Open or escalated" />
        <Stat label="Escalated" value={counts.escalated} tone="warn" hint="Need a second look" />
        <Stat label="Handled today" value={handled} tone="ok" hint="Closed in the last 24 hours" />
      </div>

      <div className="adm-toolbar adm-reports-toolbar">
        <Chips
          label="Show reports"
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setSelected([]);
            setActiveId(null);
          }}
          options={[
            { value: "open", label: "Open", count: counts.open },
            { value: "escalated", label: "Escalated", count: counts.escalated },
            { value: "removed", label: "Removed", count: counts.removed },
            { value: "dismissed", label: "Dismissed", count: counts.dismissed },
            { value: "all", label: "All", count: counts.all },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="Search notes or people" label="Search reports" />
      </div>

      <div className="adm-reports-bar">
        {selectable.length > 0 && (
          <label className="adm-reports-check is-all">
            <input
              type="checkbox"
              checked={allChosen}
              ref={(el) => {
                if (el) el.indeterminate = chosen.length > 0 && !allChosen;
              }}
              onChange={() => setSelected(allChosen ? [] : selectable.map((r) => r.id))}
            />
            <span>{allChosen ? "Clear all" : `Select all ${selectable.length}`}</span>
          </label>
        )}
        <p className="adm-reports-hint">
          <kbd>J</kbd>
          <kbd>K</kbd> move <span aria-hidden>·</span> <kbd>R</kbd> remove <span aria-hidden>·</span> <kbd>D</kbd> dismiss <span aria-hidden>·</span> <kbd>E</kbd> escalate{" "}
          <span aria-hidden>·</span> <kbd>X</kbd> select <span aria-hidden>·</span> <kbd>U</kbd> undo
        </p>
      </div>

      {done && (
        <div className="adm-reports-undo" role="status">
          <span className="min-w-0 flex-1 truncate">{done.label}</span>
          <button type="button" className="adm-btn is-small is-quiet" onClick={undoLast}>
            Undo
          </button>
          <button type="button" className="adm-icon-btn adm-reports-undo-x" aria-label="Hide" onClick={() => setDone(null)}>
            ×
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <Card>{empty}</Card>
      ) : (
        <div className="adm-reports-list">
          {visible.map((r) => {
            const status = statusOf(r);
            return (
              <ReportCard
                key={r.id}
                r={r}
                status={status}
                active={active?.id === r.id}
                selected={selected.includes(r.id)}
                sender={byName.get(r.sender)}
                until={state.users[r.sender]?.until}
                hidden={state.hiddenNotes.includes(r.noteId)}
                log={lastLog.get(r.id)}
                onActive={() => setActiveId(r.id)}
                onSelect={() => toggle(r.id)}
                onDecide={(kind) => setDialog({ kind, ids: [r.id] })}
                onBack={() => back(r)}
              />
            );
          })}

          {chosen.length > 0 && (
            <div className="adm-reports-bulk" role="region" aria-label="Selected reports">
              <span className="mr-auto text-sm">
                <b>{chosen.length}</b> selected
              </span>
              <button type="button" className="adm-btn is-small is-ember" onClick={() => setDialog({ kind: "remove", ids: chosen.map((r) => r.id) })}>
                Remove {chosen.length}
              </button>
              <button type="button" className="adm-btn is-small" onClick={() => setDialog({ kind: "dismiss", ids: chosen.map((r) => r.id) })}>
                Dismiss {chosen.length}
              </button>
              <button type="button" className="adm-btn is-small is-quiet" onClick={() => setSelected([])}>
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {dialog && dialogList.length > 0 && (
        <Confirm
          key={`${dialog.kind}:${dialog.ids.join(",")}`}
          {...ask(dialog.kind, dialogList)}
          onConfirm={(why) => run(dialog.kind, dialog.ids, why)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

/** What the confirm step says for each call. */
function ask(kind: Kind, list: Report[]) {
  const n = list.length;
  const r = list[0];
  const many = n > 1;
  switch (kind) {
    case "remove":
      return {
        title: many ? `Remove ${n} notes?` : "Remove this note?",
        body: many ? "They come off their walls and the reports close. Each one is logged." : `It comes off @${r.wall}'s wall and the report closes. Reopen brings it back.`,
        confirm: many ? `Remove ${n}` : "Remove note",
        tone: "bad" as const,
        reason: "Why (goes in the log)",
        reasons: removeWhy(list),
      };
    case "warn":
      return {
        title: `Remove and warn @${r.sender}?`,
        body: "The note comes off the wall and they get a warning with your reason.",
        confirm: "Remove & warn",
        tone: "bad" as const,
        reason: "Reason (they'll see this)",
        reasons: removeWhy(list),
      };
    case "suspend":
      return {
        title: `Suspend @${r.sender} for 7 days?`,
        body: "The note comes off the wall. They can't sign in or pin for 7 days, and they're told why.",
        confirm: "Remove & suspend",
        tone: "bad" as const,
        reason: "Reason (they'll see this)",
        reasons: removeWhy(list),
      };
    case "ban":
      return {
        title: `Ban @${r.sender}?`,
        body: "The note comes off the wall and they can't sign in or pin anymore. You can lift a ban in Users.",
        confirm: "Remove & ban",
        tone: "bad" as const,
        reason: "Reason (they'll see this)",
        reasons: removeWhy(list),
      };
    case "dismiss":
      return {
        title: many ? `Dismiss ${n} reports?` : "Dismiss this report?",
        body: many ? "The notes stay up and the reports close." : "The note stays up and the report closes.",
        confirm: many ? `Dismiss ${n}` : "Dismiss",
        tone: "ember" as const,
        reason: "Why",
        reasons: DISMISS_WHY,
      };
    case "escalate":
      return {
        title: "Escalate for a second look?",
        body: "It moves to Escalated, so it isn't lost in the queue. You can still act on it there.",
        confirm: "Escalate",
        tone: "ember" as const,
        reason: "What needs a second look?",
        reasons: ESCALATE_WHY,
      };
  }
}

/* ------------------------------------------------------------ One report */

function ReportCard({
  r,
  status,
  active,
  selected,
  sender,
  until,
  hidden,
  log,
  onActive,
  onSelect,
  onDecide,
  onBack,
}: {
  r: Report;
  status: ReportStatus;
  active: boolean;
  selected: boolean;
  sender?: AdminUser;
  until?: number;
  hidden: boolean;
  log?: AuditEntry;
  onActive: () => void;
  onSelect: () => void;
  onDecide: (kind: Kind) => void;
  onBack: () => void;
}) {
  const live = canAct(status);
  const p = priority(r);
  const gone = status === "removed" || hidden;
  const senderNow = sender?.status ?? "active";
  const banned = senderNow === "banned";
  const past = sender?.reportsAgainst ?? 0;

  return (
    <article
      id={`report-${r.id}`}
      tabIndex={-1}
      className={`adm-card adm-reports-item${active ? " is-active" : ""}${live ? ` is-${p.level.toLowerCase()}` : " is-closed"}`}
      aria-label={`Report ${r.id}: ${SHORT[r.reason]}`}
      aria-current={active || undefined}
      onFocus={onActive}
      onClick={onActive}
    >
      <header className="adm-reports-top">
        {live && (
          <label className="adm-reports-check">
            <input type="checkbox" checked={selected} onChange={onSelect} />
            <span className="sr-only">Select report {r.id}</span>
          </label>
        )}
        {live && <Badge tone={LEVEL_TONE[p.level]}>{p.level}</Badge>}
        {status !== "open" && <Badge tone={STATUS_TONE[status]}>{status}</Badge>}
        <span className="adm-reports-reason">{SHORT[r.reason]}</span>
        <span className="adm-reports-meta">
          {live ? `Waiting ${waited(r.at)}` : `Reported ${agoHours(r.at)}`}
          <span aria-hidden> · </span>
          {r.id}
        </span>
      </header>

      <div className="adm-reports-body">
        <div className="adm-reports-left">
          <figure className={`adm-note adm-reports-note${gone ? " is-gone" : ""}`}>
            <blockquote className="adm-reports-msg">{r.message}</blockquote>
            <figcaption>
              <small>
                Note {r.noteId} · {r.anonymous ? "pinned anonymously" : "pinned with their name"}
              </small>
            </figcaption>
            {gone && <span className="adm-reports-stamp">{status === "removed" ? "Removed" : "Hidden"}</span>}
          </figure>

          <div className="adm-reports-why">
            <p className="adm-label">Reason</p>
            <p className="font-semibold">{r.reason}</p>
            {r.details && <blockquote className="adm-reports-quote">&ldquo;{r.details}&rdquo;</blockquote>}
            {r.alsoReported > 0 && (
              <p className="adm-reports-also">
                +{r.alsoReported} {r.alsoReported === 1 ? "other" : "others"} reported this
              </p>
            )}
          </div>
        </div>

        <dl className="adm-reports-people">
          <div>
            <dt className="adm-label">Pinned by</dt>
            <dd>
              <Person username={r.sender} />
              {r.anonymous && (
                <span>
                  <Badge tone="info">Anonymous to everyone else</Badge>
                </span>
              )}
              <p className="adm-reports-history">
                <StatusBadge status={senderNow} />
                {senderNow === "suspended" && until && <span>until {new Date(until).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
                <span className={past >= 3 ? "is-bad" : ""}>{past === 0 ? "No past reports" : `${past} past ${past === 1 ? "report" : "reports"} against them`}</span>
                {sender && <span>Joined {agoHours(sender.joined * 24)}</span>}
              </p>
            </dd>
          </div>
          <div>
            <dt className="adm-label">On the wall of</dt>
            <dd>
              <Person username={r.wall} />
            </dd>
          </div>
          <div>
            <dt className="adm-label">Reported by</dt>
            <dd>
              <Person username={r.reporter} />
            </dd>
          </div>
        </dl>
      </div>

      <footer className="adm-reports-foot">
        {(log || !live) && (
          <p className="adm-reports-log">
            {log ? (
              <>
                <b>{log.action}</b> by {ADMIN_ACCOUNT.name} · {agoMs(log.at)}
                {log.detail && <> · &ldquo;{log.detail}&rdquo;</>}
              </>
            ) : (
              <>{cap(status)} before this device kept a log.</>
            )}
          </p>
        )}

        {live ? (
          <div className="adm-reports-actions">
            <div className="adm-reports-group">
              <button type="button" className="adm-btn is-small is-ember" onClick={() => onDecide("remove")}>
                Remove note
              </button>
              <button type="button" className="adm-btn is-small is-quiet" onClick={() => onDecide("dismiss")}>
                Dismiss
              </button>
              {status === "open" ? (
                <button type="button" className="adm-btn is-small is-quiet" onClick={() => onDecide("escalate")}>
                  Escalate
                </button>
              ) : (
                <button type="button" className="adm-btn is-small is-quiet" onClick={onBack}>
                  Back to open
                </button>
              )}
            </div>
            <div className="adm-reports-group" role="group" aria-label={`Remove the note and act on @${r.sender}`}>
              {banned ? (
                <span className="adm-reports-meta">Sender is already banned</span>
              ) : (
                <>
                  <button type="button" className="adm-btn is-small" onClick={() => onDecide("warn")}>
                    Remove &amp; warn
                  </button>
                  <button type="button" className="adm-btn is-small" onClick={() => onDecide("suspend")}>
                    Remove &amp; suspend 7 days
                  </button>
                  <button type="button" className="adm-btn is-small is-bad" onClick={() => onDecide("ban")}>
                    Ban sender
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="adm-reports-actions">
            <button type="button" className="adm-btn is-small is-quiet" onClick={onBack}>
              Reopen
            </button>
          </div>
        )}
      </footer>
    </article>
  );
}
