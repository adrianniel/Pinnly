"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Avatar } from "../wall/Avatar";
import { NOTES, PAYMENTS, REPORTS, USERS, agoHours, agoMs, peso, type AdminUser, type UserStatus } from "./data";
import { act, logOnly, useAdminState, userOverride, withUser, type AdminState } from "./store";
import { Badge, Card, Chips, Confirm, Drawer, Empty, PageHead, Person, SearchBox, Stat, StatusBadge, toast, useUsers } from "./ui";
import "./users.css";

/*
 * Users: every account in one list. Search and filter it, open one person
 * to see their payments, reports, notes and the team's history with them,
 * and act on the account: message, warn, suspend, ban, verify, export their
 * data, or delete it. Every action is logged with its reason.
 */

type StatusFilter = "all" | UserStatus;
type Plan = "all" | "free" | "plus";
type Sort = "newest" | "seen" | "reported" | "spent" | "visits";

const SORTS: Record<Sort, { label: string; by: (a: AdminUser, b: AdminUser) => number }> = {
  newest: { label: "Newest", by: (a, b) => a.joined - b.joined },
  seen: { label: "Last seen", by: (a, b) => a.lastSeen - b.lastSeen },
  reported: { label: "Most reported", by: (a, b) => b.reportsAgainst - a.reportsAgainst },
  spent: { label: "Most spent", by: (a, b) => b.spent - a.spent },
  visits: { label: "Most visits", by: (a, b) => b.visits - a.visits },
};

const STATUS_LABEL: Record<StatusFilter, string> = { all: "All", active: "Active", warned: "Warned", suspended: "Suspended", banned: "Banned" };

/** Reports against someone that make them worth a look. */
const HOT = 3;
/** Rows shown before "Show more". */
const PAGE = 25;
const DAY = 86400_000;

/* ------------------------------------------------------------ Helpers */

/** A date and time, short: "Sat, Dec 20, 3:05 PM". */
const when = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "in 3 days", "in 5 hours", from now. */
function inTime(ms: number, now: number) {
  const h = (ms - now) / 3600_000;
  if (h < 1) return "in under an hour";
  if (h < 24) return `in ${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `in ${d} day${d === 1 ? "" : "s"}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Save text as a file on this device. */
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (v: string | number | boolean) => {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const s = typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Accounts the team deleted (the audit log is the record, for now). */
const deletedSet = (s: AdminState) => new Set(s.audit.filter((a) => a.action === "Deleted account").map((a) => a.target.replace(/^@/, "")));

/** The time now, read once per mount (render stays pure). */
const useNow = () => useState(Date.now)[0];

const noSubscribe = () => () => {};
/** False on the server and while hydrating; true after. For text that depends on this device's clock or time zone. */
const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

/* ------------------------------------------------------------ Page */

export function Users() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const users = useUsers();
  const state = useAdminState();
  const now = useNow();

  // ?q= from the top bar fills the search; a new one replaces it. A link
  // that drops ?q= (a Person link, say) leaves the search as it is.
  const q = params.get("q") ?? "";
  const [query, setQuery] = useState(q);
  const [seenQ, setSeenQ] = useState(q);
  if (q !== seenQ) {
    setSeenQ(q);
    if (q) setQuery(q);
  }
  const [status, setStatus] = useState<StatusFilter>("all");
  const [plan, setPlan] = useState<Plan>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [limit, setLimit] = useState(PAGE);

  const openName = params.get("u");
  const select = useCallback(
    (username: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (username) next.set("u", username);
      else next.delete("u");
      const s = next.toString();
      router.replace(s ? `${path}?${s}` : path, { scroll: false });
    },
    [params, path, router],
  );
  const close = useCallback(() => select(null), [select]);

  const deleted = useMemo(() => deletedSet(state), [state]);

  // Search and plan first, so the status chips count what's left.
  const needle = query.trim().toLowerCase().replace(/^@/, "");
  const base = users.filter(
    (u) =>
      (!needle || [u.name, u.username, u.email, u.city].some((f) => f.toLowerCase().includes(needle))) &&
      (plan === "all" || (plan === "plus" ? u.extensions > 0 : u.extensions === 0)),
  );
  const count = (s: StatusFilter) => (s === "all" ? base.length : base.filter((u) => u.status === s).length);
  const shown = base.filter((u) => status === "all" || u.status === status).sort(SORTS[sort].by);
  const filtered = needle !== "" || status !== "all" || plan !== "all";

  const clear = () => {
    setQuery("");
    setStatus("all");
    setPlan("all");
    setLimit(PAGE);
    if (q) {
      const next = new URLSearchParams(params.toString());
      next.delete("q");
      const s = next.toString();
      router.replace(s ? `${path}?${s}` : path, { scroll: false });
    }
  };

  const exportList = () => {
    const head = ["username", "name", "email", "city", "status", "verified", "plan", "extensions", "reveals", "notes_on_wall", "friends", "reports_against", "spent_php", "joined_days_ago", "last_seen_hours_ago"];
    const rows = shown.map((u) => [u.username, u.name, u.email, u.city, deleted.has(u.username) ? "deleted" : u.status, u.verified, u.extensions > 0 ? "Wall+" : "Free", u.extensions, u.revealsBought, u.notesOnWall, u.friends, u.reportsAgainst, u.spent, u.joined, u.lastSeen]);
    download(`pinnly-users-${new Date(now).toISOString().slice(0, 10)}.csv`, [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n"), "text/csv");
    logOnly({ action: "Exported user list", target: "users", detail: `${plural(rows.length, "account")}${filtered ? " (filtered)" : ""}`, area: "users" });
    toast(`Saved ${plural(rows.length, "account")} as CSV`);
  };

  const modified = (e: MouseEvent) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0;
  // A plain click on the name link opens the drawer in place (keeping the
  // search and scroll); a ctrl/cmd click still opens a new tab.
  const onRowCapture = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a") && !modified(e)) e.preventDefault();
  };
  const onRow = (e: MouseEvent, username: string) => {
    if ((e.target as HTMLElement).closest("a") && modified(e)) return;
    select(username);
  };

  // Numbers at a glance, across everyone.
  const onToday = users.filter((u) => u.lastSeen < 24).length;
  const newWeek = users.filter((u) => u.joined <= 7).length;
  const plus = users.filter((u) => u.extensions > 0).length;
  const toCheck = users.filter((u) => u.reportsAgainst >= HOT && u.status !== "banned").length;

  const open = openName ? users.find((u) => u.username === openName) : undefined;

  return (
    <>
      <PageHead
        kicker="People"
        title="Users"
        sub="Every account on Pinnly. Open one to see what they've done and act on it."
        actions={
          <button type="button" className="adm-btn is-quiet" onClick={exportList} disabled={shown.length === 0}>
            <DownloadIcon /> Export list
          </button>
        }
      />

      <div className="adm-grid is-stats">
        <Stat label="Accounts" value={users.length.toLocaleString("en-US")} hint={`${plural(newWeek, "new account")} this week`} />
        <Stat label="On in the last day" value={onToday} hint={`${Math.round((onToday / Math.max(1, users.length)) * 100)}% of everyone`} tone="ok" />
        <Stat label="On Wall+" value={plus} hint="bought or earned an extension" tone="ember" />
        <Stat label="Worth a look" value={toCheck} hint={`reported ${HOT}+ times, not banned`} tone={toCheck ? "bad" : undefined} />
      </div>

      <Card className="adm-users-list">
        <div className="adm-toolbar">
          <SearchBox
            value={query}
            onChange={(v) => {
              setQuery(v);
              setLimit(PAGE);
            }}
            placeholder="Name, @username, email or city"
            label="Search users"
          />
          <label className="adm-users-select">
            <span className="sr-only">Plan</span>
            <select
              className="adm-input"
              value={plan}
              onChange={(e) => {
                setPlan(e.target.value as Plan);
                setLimit(PAGE);
              }}
            >
              <option value="all">All plans</option>
              <option value="free">Free</option>
              <option value="plus">Wall+</option>
            </select>
          </label>
          <label className="adm-users-select">
            <span className="adm-label">Sort</span>
            <select className="adm-input" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              {(Object.keys(SORTS) as Sort[]).map((s) => (
                <option key={s} value={s}>
                  {SORTS[s].label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Chips<StatusFilter>
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setLimit(PAGE);
          }}
          options={(Object.keys(STATUS_LABEL) as StatusFilter[]).map((s) => ({ value: s, label: STATUS_LABEL[s], count: count(s) }))}
        />

        <div className="adm-users-meta">
          <p aria-live="polite">
            {shown.length === users.length ? `All ${plural(users.length, "account")}` : `${shown.length} of ${plural(users.length, "account")}`}
          </p>
          {filtered && (
            <button type="button" className="adm-btn is-quiet is-small" onClick={clear}>
              Clear filters
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <Empty title="No one matches">Try another name, or clear the filters.</Empty>
        ) : (
          <>
            {/* Laptop: a table. */}
            <div className="adm-table-wrap adm-users-table">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Status</th>
                    <th scope="col">Plan</th>
                    <th scope="col" className="is-num">
                      Notes
                    </th>
                    <th scope="col" className="is-num">
                      Friends
                    </th>
                    <th scope="col" className="is-num">
                      Reports
                    </th>
                    <th scope="col" className="is-num">
                      Spent
                    </th>
                    <th scope="col">Joined</th>
                    <th scope="col">Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, limit).map((u) => {
                    const o = userOverride(state, u.username);
                    return (
                      <tr key={u.username} className={`is-link ${openName === u.username ? "adm-users-current" : ""}`} onClickCapture={onRowCapture} onClick={(e) => onRow(e, u.username)}>
                        <td>
                          <Person username={u.username} />
                        </td>
                        <td>
                          <StatusCell user={u} until={o.until} deleted={deleted.has(u.username)} now={now} />
                        </td>
                        <td>
                          <PlanBadge user={u} />
                        </td>
                        <td className="is-num">{u.notesOnWall}</td>
                        <td className="is-num">{u.friends}</td>
                        <td className={`is-num ${u.reportsAgainst >= HOT ? "adm-users-hot" : ""}`}>{u.reportsAgainst}</td>
                        <td className="is-num">{u.spent ? peso(u.spent) : "—"}</td>
                        <td className="adm-users-when">{agoHours(u.joined * 24)}</td>
                        <td className="adm-users-when">{u.lastSeen < 0.25 ? "on now" : agoHours(u.lastSeen)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phone: one card per person. */}
            <ul className="adm-users-cards">
              {shown.slice(0, limit).map((u) => {
                const o = userOverride(state, u.username);
                return (
                  <li key={u.username}>
                    <button type="button" className="adm-users-card" onClick={() => select(u.username)} aria-label={`Open ${u.name}, @${u.username}`}>
                      <Avatar person={u} size={40} />
                      <span className="adm-users-card-main">
                        <span className="adm-users-card-name">
                          <b>{u.name}</b>
                          <PlanBadge user={u} />
                        </span>
                        <span className="adm-users-card-sub">
                          @{u.username} · {u.city}
                        </span>
                        <span className="adm-users-card-badges">
                          <StatusCell user={u} until={o.until} deleted={deleted.has(u.username)} now={now} />
                        </span>
                        <span className="adm-users-card-nums">
                          <span>{plural(u.notesOnWall, "note")}</span>
                          <span>{plural(u.friends, "friend")}</span>
                          <span className={u.reportsAgainst >= HOT ? "adm-users-hot" : ""}>{plural(u.reportsAgainst, "report")}</span>
                          {u.spent > 0 && <span>{peso(u.spent)}</span>}
                          <span>{u.lastSeen < 0.25 ? "on now" : `seen ${agoHours(u.lastSeen)}`}</span>
                        </span>
                      </span>
                      <svg className="adm-users-chev" viewBox="0 0 24 24" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </button>
                  </li>
                );
              })}
            </ul>

            {shown.length > limit && (
              <div className="adm-users-more">
                <button type="button" className="adm-btn is-quiet" onClick={() => setLimit((l) => l + PAGE)}>
                  Show {Math.min(PAGE, shown.length - limit)} more
                </button>
              </div>
            )}
          </>
        )}
      </Card>

      {open && <UserDrawer key={open.username} user={open} onClose={close} />}
    </>
  );
}

/* ------------------------------------------------------------ Table bits */

function StatusCell({ user, until, deleted, now }: { user: AdminUser; until?: number; deleted: boolean; now: number }) {
  return (
    <span className="adm-users-status">
      {deleted ? <Badge tone="muted">deleted</Badge> : <StatusBadge status={user.status} />}
      {user.verified && !deleted && (
        <Badge tone="info">
          <TickIcon /> verified
        </Badge>
      )}
      {user.status === "suspended" && until && !deleted && <small>{until > now ? `until ${when(until)}` : "time's up"}</small>}
    </span>
  );
}

function PlanBadge({ user }: { user: AdminUser }) {
  return user.extensions > 0 ? <Badge tone="ember">Wall+ ×{user.extensions}</Badge> : <span className="adm-users-free">Free</span>;
}

/* ------------------------------------------------------------ One user */

type Dialog = null | "warn" | "suspend" | "ban" | "restore" | "unverify" | "reset" | "photo" | "delete" | { removeNote: number };

const WARN_REASONS = ["Hurtful notes", "Spam", "Sharing private info", "Fake account"];
const BAN_REASONS = ["Keeps bullying after a warning", "Spam account", "Threats", "Sharing private info again"];
const RESTORE_REASONS = ["Appeal accepted", "Suspension served", "It was a mistake"];
const SUSPEND_DAYS = [1, 7, 30] as const;

const TEMPLATES = [
  { label: "Note removed", text: "Hi! A note you pinned was taken down because it broke our rules. Please keep notes kind. Thanks for understanding." },
  { label: "We fixed it", text: "Thanks for telling us. We looked into it and it's fixed now." },
  { label: "All clear", text: "Your account is back to normal. Thanks for your patience!" },
];

function UserDrawer({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const state = useAdminState();
  const now = useNow();
  const mounted = useMounted();
  const o = userOverride(state, user.username);
  const at = `@${user.username}`;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [days, setDays] = useState<(typeof SUSPEND_DAYS)[number]>(7);
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [allNotes, setAllNotes] = useState(false);
  const msgId = useId();
  const noteId = useId();

  const history = state.audit.filter((a) => a.target === at);
  const deleted = history.some((a) => a.action === "Deleted account");
  const photoGone = history.some((a) => a.action === "Removed profile photo");
  const lastReset = history.find((a) => a.action === "Sent password reset");
  const payments = PAYMENTS.filter((p) => p.username === user.username).sort((a, b) => a.at - b.at);
  const reports = REPORTS.filter((r) => r.sender === user.username);
  const pinned = NOTES.filter((n) => n.sender === user.username).sort((a, b) => a.at - b.at);
  const invited = USERS.filter((u) => u.invitedBy === user.username);
  const messages = o.messages ?? [];
  const teamNotes = o.notes ?? [];
  const suspendedFor = user.status === "suspended" && o.until ? o.until : undefined;

  // Escape in a confirm step closes only that step, not the drawer behind it.
  useEffect(() => {
    if (!dialog) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setDialog(null);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [dialog]);

  /** Change this user and log it, then say so. */
  const change = (patch: (u: ReturnType<typeof userOverride>) => ReturnType<typeof userOverride>, action: string, detail: string | undefined, done: string) => {
    act((s) => withUser(s, user.username, patch), { action, target: at, detail, area: "users" });
    toast(done);
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!t) return;
    change((u) => ({ ...u, messages: [...(u.messages ?? []), { at: Date.now(), text: t }] }), "Sent message", t.length > 90 ? `${t.slice(0, 90)}…` : t, `Message sent to ${at}`);
    setMessage("");
  };

  const addNote = () => {
    const t = note.trim();
    if (!t) return;
    change((u) => ({ ...u, notes: [...(u.notes ?? []), t] }), "Added team note", t, "Team note saved");
    setNote("");
  };

  const exportData = () => {
    const data = {
      exported: new Date().toISOString(),
      about: "Everything Pinnly keeps about this account. Design preview: built from sample data.",
      account: {
        username: user.username,
        name: user.name,
        email: user.email,
        city: user.city,
        joined: new Date(now - user.joined * DAY).toISOString().slice(0, 10),
        signUpWith: user.signup,
        invitedBy: user.invitedBy ?? null,
        status: deleted ? "deleted" : user.status,
        verified: user.verified,
      },
      wall: { private: user.private, closed: user.closed, notes: user.notesOnWall, extensions: user.extensions, visits: user.visits },
      friends: user.friends,
      purchases: payments.map((p) => ({ ref: p.ref, product: p.product, amount: p.amount, currency: "PHP", method: p.method, date: new Date(now - p.at * DAY).toISOString().slice(0, 10), status: state.refunds.includes(p.id) ? "refunded" : p.status })),
      revealsBought: user.revealsBought,
      // Their own notes; who reported them stays private.
      notesPinned: pinned.map((n) => ({ id: n.id, onWall: n.wall, anonymous: n.anonymous, message: n.message, hidden: n.hidden || state.hiddenNotes.includes(n.id) })),
      reportsOnTheirNotes: reports.map((r) => ({ note: r.noteId, reason: r.reason, outcome: state.reports[r.id] ?? r.status })),
      messagesFromPinnly: messages.map((m) => ({ date: new Date(m.at).toISOString(), text: m.text })),
    };
    download(`pinnly-${user.username}-data.json`, JSON.stringify(data, null, 2), "application/json");
    logOnly({ action: "Exported data", target: at, detail: "Privacy request: their data as a JSON file", area: "users" });
    toast(`Saved ${at}'s data`);
  };

  const footer = (
    <>
      <button
        type="button"
        className="adm-btn is-ember"
        disabled={deleted}
        onClick={() => {
          const box = document.getElementById(msgId) as HTMLTextAreaElement | null;
          box?.scrollIntoView({ behavior: "smooth", block: "center" });
          box?.focus({ preventScroll: true });
        }}
      >
        Send message
      </button>
      <Link href={`/w/${encodeURIComponent(user.username)}`} target="_blank" rel="noopener" className="adm-btn is-quiet">
        View wall <OutIcon />
        <span className="sr-only">(opens in a new tab)</span>
      </Link>
    </>
  );

  return (
    <>
      <Drawer title={user.name} kicker="Account" onClose={onClose} footer={footer}>
        <div className="adm-users-body">
          {/* Who they are */}
          <div className="adm-users-profile">
            <Avatar person={user} size={56} />
            <div className="min-w-0">
              <p className="adm-users-handle">@{user.username}</p>
              <p className="adm-users-email">{user.email}</p>
              <div className="adm-users-badges">
                {deleted ? <Badge tone="muted">deleted</Badge> : <StatusBadge status={user.status} />}
                {user.verified && !deleted && (
                  <Badge tone="info">
                    <TickIcon /> verified
                  </Badge>
                )}
                <PlanBadge user={user} />
                {user.private && <Badge>private wall</Badge>}
                {user.closed && <Badge tone="warn">closed to notes</Badge>}
              </div>
            </div>
          </div>

          {deleted && <p className="adm-users-callout is-muted">This account was deleted. Only the record and the audit log are left.</p>}
          {!deleted && suspendedFor && (
            <p className={`adm-users-callout ${suspendedFor > now ? "is-bad" : "is-warn"}`}>
              {suspendedFor > now ? (
                <>
                  Suspended until <b>{when(suspendedFor)}</b> ({inTime(suspendedFor, now)}). They can&rsquo;t pin or open their wall until then.
                </>
              ) : (
                <>
                  Their suspension ended {when(suspendedFor)}.{" "}
                  <button type="button" className="adm-users-inline" onClick={() => setDialog("restore")}>
                    Restore them
                  </button>
                </>
              )}
            </p>
          )}
          {!deleted && user.status === "suspended" && !suspendedFor && <p className="adm-users-callout is-bad">Suspended, with no end date set.</p>}
          {!deleted && user.status === "banned" && <p className="adm-users-callout is-bad">Banned: they can&rsquo;t log in, and their wall is hidden.</p>}
          {!deleted && user.reportsAgainst >= HOT && user.status === "active" && (
            <p className="adm-users-callout is-warn">Notes they pinned were reported {user.reportsAgainst} times. Check them below before you decide.</p>
          )}

          {/* The numbers */}
          <Card title="Details">
            <dl className="adm-dl">
              <dt>Joined</dt>
              <dd>
                {/* The date waits for the browser, so the server's clock and time zone can't make it differ. */}
                {mounted && `${new Date(now - user.joined * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · `}
                {agoHours(user.joined * 24)}
              </dd>
              <dt>Last seen</dt>
              <dd>{user.lastSeen < 0.25 ? "on now" : agoHours(user.lastSeen)}</dd>
              <dt>City</dt>
              <dd>{user.city}</dd>
              <dt>Signed up with</dt>
              <dd>{user.signup === "google" ? "Google" : "Email"}</dd>
              <dt>Invited by</dt>
              <dd className="adm-users-dd-person">{user.invitedBy ? <Person username={user.invitedBy} size={22} /> : "No one"}</dd>
              <dt>Invited</dt>
              <dd>{plural(invited.length, "person", "people")}</dd>
              <dt>Friends</dt>
              <dd>{user.friends}</dd>
              <dt>Notes on their wall</dt>
              <dd>{user.notesOnWall}</dd>
              <dt>Notes pinned elsewhere</dt>
              <dd>{user.notesPinned}</dd>
              <dt>Wall visits</dt>
              <dd>{user.visits.toLocaleString("en-US")}</dd>
              <dt>Wall+ extensions</dt>
              <dd>{user.extensions}</dd>
              <dt>Reveals bought</dt>
              <dd>{user.revealsBought}</dd>
              <dt>Reports they sent</dt>
              <dd>{user.reportsMade}</dd>
              <dt>Total spent</dt>
              <dd>{peso(user.spent)}</dd>
            </dl>
            <div className="adm-users-wallset">
              <span className="adm-label">Wall settings</span>
              <span>{user.private ? "Private: friends only" : "Public: anyone with the link"}</span>
              <span>{user.closed ? "Closed to new notes" : "Open to new notes"}</span>
            </div>
          </Card>

          {/* What the team can do */}
          <Card title="Actions">
            <div className="adm-users-actions">
              <p className="adm-label">Standing</p>
              <div className="adm-users-btns">
                {user.status !== "warned" && user.status !== "banned" && (
                  <button type="button" className="adm-btn is-small" disabled={deleted} onClick={() => setDialog("warn")}>
                    Warn
                  </button>
                )}
                {user.status !== "banned" && (
                  <button type="button" className="adm-btn is-small" disabled={deleted} onClick={() => setDialog("suspend")}>
                    {user.status === "suspended" ? "Change suspension" : "Suspend"}
                  </button>
                )}
                {user.status !== "banned" && (
                  <button type="button" className="adm-btn is-small adm-users-danger" disabled={deleted} onClick={() => setDialog("ban")}>
                    Ban
                  </button>
                )}
                {user.status !== "active" && !deleted && (
                  <button type="button" className="adm-btn is-small is-quiet" onClick={() => setDialog("restore")}>
                    Restore to active
                  </button>
                )}
                {user.verified ? (
                  <button type="button" className="adm-btn is-small is-quiet" disabled={deleted} onClick={() => setDialog("unverify")}>
                    Remove verified tick
                  </button>
                ) : (
                  <button
                    type="button"
                    className="adm-btn is-small is-quiet"
                    disabled={deleted}
                    onClick={() => change((u) => ({ ...u, verified: true }), "Verified", "Gave the verified tick", `${at} is verified`)}
                  >
                    <TickIcon /> Verify
                  </button>
                )}
              </div>

              <p className="adm-label">Account</p>
              <div className="adm-users-btns">
                <button type="button" className="adm-btn is-small is-quiet" disabled={deleted} onClick={() => setDialog("reset")}>
                  Send password reset
                </button>
                <button type="button" className="adm-btn is-small is-quiet" disabled={deleted || photoGone} onClick={() => setDialog("photo")}>
                  {photoGone ? "Photo removed" : "Remove profile photo"}
                </button>
                <button type="button" className="adm-btn is-small is-quiet" onClick={exportData}>
                  <DownloadIcon /> Export their data
                </button>
                <button type="button" className="adm-btn is-small adm-users-danger" disabled={deleted} onClick={() => setDialog("delete")}>
                  Delete account
                </button>
              </div>
              {lastReset && <p className="adm-users-fine">Reset link last sent {agoMs(lastReset.at)}.</p>}
            </div>
          </Card>

          {/* Messages to them */}
          <Card title="Messages from the team" aside={messages.length > 0 ? <Badge>{messages.length}</Badge> : undefined}>
            {messages.length > 0 ? (
              <ol className="adm-users-msgs">
                {messages
                  .slice()
                  .reverse()
                  .map((m, i) => (
                    <li key={`${m.at}-${i}`}>
                      <p>{m.text}</p>
                      <small>{agoMs(m.at)} · from the Pinnly team</small>
                    </li>
                  ))}
              </ol>
            ) : (
              <p className="adm-users-fine">Nothing sent yet.</p>
            )}
            <form
              className="adm-users-compose"
              onSubmit={(e) => {
                e.preventDefault();
                send(message);
              }}
            >
              <label htmlFor={msgId} className="adm-label">
                Write to {at}
              </label>
              <div className="adm-chips is-small" role="group" aria-label="Start from a template">
                {TEMPLATES.map((t) => (
                  <button key={t.label} type="button" className="adm-chip" disabled={deleted} onClick={() => setMessage(t.text)}>
                    {t.label}
                  </button>
                ))}
              </div>
              <textarea id={msgId} className="adm-input" rows={3} maxLength={500} value={message} disabled={deleted} onChange={(e) => setMessage(e.target.value)} placeholder="They'll see it in their notifications, from the Pinnly team." />
              <div className="adm-users-compose-foot">
                <small>{message.length}/500</small>
                <button type="submit" className="adm-btn is-ember is-small" disabled={deleted || !message.trim()}>
                  Send
                </button>
              </div>
            </form>
          </Card>

          {/* Notes only the team sees */}
          <Card title="Team notes" aside={<span className="adm-users-fine">Only the team sees these</span>}>
            {teamNotes.length > 0 && (
              <ul className="adm-users-teamnotes">
                {teamNotes.map((n, i) => (
                  <li key={`${i}-${n}`}>
                    <p>{n}</p>
                    <button type="button" className="adm-icon-btn adm-users-x" aria-label={`Remove note: ${n}`} onClick={() => setDialog({ removeNote: i })}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form
              className="adm-users-addnote"
              onSubmit={(e) => {
                e.preventDefault();
                addNote();
              }}
            >
              <label htmlFor={noteId} className="sr-only">
                Add a team note
              </label>
              <input id={noteId} className="adm-input" value={note} maxLength={240} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Asked about a refund on Dec 2" />
              <button type="submit" className="adm-btn is-small" disabled={!note.trim()}>
                Add
              </button>
            </form>
          </Card>

          {/* Money */}
          <Card title="Payments" aside={payments.length > 0 ? <Badge>{payments.length}</Badge> : undefined}>
            {payments.length === 0 ? (
              <p className="adm-users-fine">No payments from this account.</p>
            ) : (
              <ul className="adm-users-rows">
                {payments.map((p) => {
                  const st = state.refunds.includes(p.id) ? "refunded" : p.status;
                  return (
                    <li key={p.id}>
                      <span className="min-w-0">
                        <b>{p.product === "extension" ? "Wall+ extension" : "Reveal"}</b>
                        <small>
                          {p.method} · {p.ref} · {agoHours(p.at * 24)}
                        </small>
                      </span>
                      <span className="adm-users-row-end">
                        <b className={st === "paid" ? "" : "adm-users-strike"}>{peso(p.amount)}</b>
                        <Badge tone={st === "paid" ? "ok" : st === "refunded" ? "warn" : "bad"}>{st}</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Trouble */}
          <Card title="Reports against their notes" aside={reports.length > 0 ? <Link href={`/admin/reports?q=${encodeURIComponent(user.username)}`} className="adm-users-link">Open Reports</Link> : undefined}>
            {reports.length === 0 ? (
              <p className="adm-users-fine">No reports on notes they pinned.</p>
            ) : (
              <ul className="adm-users-notes">
                {reports.map((r) => {
                  const st = state.reports[r.id] ?? r.status;
                  return (
                    <li key={r.id} className="adm-note is-paper">
                      &ldquo;{r.message}&rdquo;
                      <small>
                        On @{r.wall}&rsquo;s wall{r.anonymous ? " · pinned anonymously" : ""} · {r.reason} · {agoHours(r.at)}
                        {r.alsoReported > 0 ? ` · ${plural(r.alsoReported, "more report")}` : ""}
                      </small>
                      <span className="adm-users-note-badge">
                        <Badge tone={st === "open" ? "info" : st === "removed" ? "bad" : st === "escalated" ? "warn" : "muted"}>{st}</Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Notes they pinned" aside={pinned.length > 0 ? <Badge>{pinned.length}</Badge> : undefined}>
            {pinned.length === 0 ? (
              <p className="adm-users-fine">None in the sample yet.</p>
            ) : (
              <>
                <ul className="adm-users-notes">
                  {(allNotes ? pinned : pinned.slice(0, 4)).map((n) => {
                    const hidden = n.hidden || state.hiddenNotes.includes(n.id);
                    return (
                      <li key={n.id} className={`adm-note ${hidden ? "adm-users-hidden" : ""}`}>
                        {n.message}
                        <small>
                          On @{n.wall}&rsquo;s wall{n.anonymous ? " · pinned anonymously" : ""} · {agoHours(n.at)}
                        </small>
                        {(hidden || n.reports > 0) && (
                          <span className="adm-users-note-badge">
                            {hidden && <Badge tone="muted">hidden</Badge>}
                            {n.reports > 0 && <Badge tone="bad">{plural(n.reports, "report")}</Badge>}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {pinned.length > 4 && (
                  <button type="button" className="adm-btn is-quiet is-small mt-3" onClick={() => setAllNotes((a) => !a)}>
                    {allNotes ? "Show fewer" : `Show all ${pinned.length}`}
                  </button>
                )}
              </>
            )}
          </Card>

          {/* What the team did */}
          <Card title="Team history" aside={<Link href="/admin/audit" className="adm-users-link">Audit log</Link>}>
            {history.length === 0 ? (
              <p className="adm-users-fine">The team hasn&rsquo;t acted on this account yet.</p>
            ) : (
              <ol className="adm-users-history">
                {history.map((h) => (
                  <li key={h.id}>
                    <b>{h.action}</b>
                    {h.detail && <span> · {h.detail}</span>}
                    <small>{agoMs(h.at)}</small>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </Drawer>

      {dialog === "warn" && (
        <Confirm
          title={`Warn ${at}?`}
          body="They'll get a message from the team with the reason. Their account keeps working."
          confirm="Send warning"
          reason="Why? (they'll see this)"
          reasons={WARN_REASONS}
          onClose={() => setDialog(null)}
          onConfirm={(why) =>
            change((u) => ({ ...u, status: "warned", messages: [...(u.messages ?? []), { at: Date.now(), text: `A warning from the Pinnly team: ${why}. Please keep Pinnly kind.` }] }), "Warned", why, `${at} was warned`)
          }
        />
      )}

      {dialog === "suspend" && (
        <Confirm
          title={`Suspend ${at}?`}
          tone="bad"
          body={
            <>
              <p>They can&rsquo;t log in or pin until it ends. Their wall shows as unavailable.</p>
              <p className="adm-label mt-4 mb-2">For how long</p>
              <div className="adm-chips is-small" role="radiogroup" aria-label="How long">
                {SUSPEND_DAYS.map((d) => (
                  <button key={d} type="button" role="radio" className="adm-chip" aria-checked={days === d} onClick={() => setDays(d)}>
                    {plural(d, "day")}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs">Ends {when(now + days * DAY)}.</p>
            </>
          }
          confirm={`Suspend for ${plural(days, "day")}`}
          reason="Why?"
          reasons={WARN_REASONS}
          onClose={() => setDialog(null)}
          onConfirm={(why) => {
            const until = Date.now() + days * DAY;
            change((u) => ({ ...u, status: "suspended", until }), "Suspended", `${plural(days, "day")}, until ${when(until)}: ${why}`, `${at} is suspended for ${plural(days, "day")}`);
          }}
        />
      )}

      {dialog === "ban" && (
        <Confirm
          title={`Ban ${at}?`}
          tone="bad"
          body="They won't be able to log in, and their wall and the notes they pinned are hidden. You can restore them later."
          confirm="Ban account"
          reason="Why?"
          reasons={BAN_REASONS}
          onClose={() => setDialog(null)}
          onConfirm={(why) => change((u) => ({ ...u, status: "banned", until: undefined }), "Banned", why, `${at} is banned`)}
        />
      )}

      {dialog === "restore" && (
        <Confirm
          title={`Restore ${at}?`}
          body="Their account goes back to active, with nothing held against it."
          confirm="Restore"
          reason="Why?"
          reasons={RESTORE_REASONS}
          onClose={() => setDialog(null)}
          onConfirm={(why) => change((u) => ({ ...u, status: "active", until: undefined }), "Restored to active", why, `${at} is active again`)}
        />
      )}

      {dialog === "unverify" && (
        <Confirm
          title="Remove the verified tick?"
          body={`${at} won't show the blue tick any more.`}
          confirm="Remove tick"
          tone="bad"
          reason="Why?"
          reasons={["Not who they say", "Asked to remove it", "Name changed"]}
          onClose={() => setDialog(null)}
          onConfirm={(why) => change((u) => ({ ...u, verified: false }), "Removed verified tick", why, `Removed ${at}'s verified tick`)}
        />
      )}

      {dialog === "reset" && (
        <Confirm
          title="Send a password reset link?"
          body={
            <>
              A link to set a new password goes to <b>{user.email}</b>. Their current password keeps working until they use it.
            </>
          }
          confirm="Send link"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            logOnly({ action: "Sent password reset", target: at, detail: `Link sent to ${user.email}`, area: "users" });
            toast(`Reset link sent to ${user.email}`);
          }}
        />
      )}

      {dialog === "photo" && (
        <Confirm
          title="Remove their profile photo?"
          tone="bad"
          body="Their initial shows instead. They can upload a new one."
          confirm="Remove photo"
          reason="Why? (they'll see this)"
          reasons={["Not appropriate", "Someone else's photo", "Impersonation"]}
          onClose={() => setDialog(null)}
          onConfirm={(why) =>
            change((u) => ({ ...u, messages: [...(u.messages ?? []), { at: Date.now(), text: `We removed your profile photo: ${why}.` }] }), "Removed profile photo", why, `Removed ${at}'s photo`)
          }
        />
      )}

      {typeof dialog === "object" && dialog !== null && (
        <Confirm
          title="Remove this team note?"
          tone="bad"
          body={<q>{teamNotes[dialog.removeNote]}</q>}
          confirm="Remove"
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const gone = teamNotes[dialog.removeNote];
            change((u) => ({ ...u, notes: (u.notes ?? []).filter((_, i) => i !== dialog.removeNote) }), "Removed team note", gone, "Team note removed");
          }}
        />
      )}

      {dialog === "delete" && (
        <DeleteDialog
          username={user.username}
          onClose={() => setDialog(null)}
          onConfirm={(why) => change((u) => ({ ...u, status: "banned", until: undefined }), "Deleted account", why, `${at} was deleted`)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ Delete */

/** Deleting asks the most: a reason, and their username typed out. */
function DeleteDialog({ username, onConfirm, onClose }: { username: string; onConfirm: (why: string) => void; onClose: () => void }) {
  const reasons = ["They asked us to", "Privacy request", "Fake or spam account", "Broke the rules again"];
  const [why, setWhy] = useState(reasons[0]);
  const [typed, setTyped] = useState("");
  const id = useId();
  const typeId = useId();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const ok = typed.trim().replace(/^@/, "").toLowerCase() === username.toLowerCase() && why.trim().length > 0;

  return (
    <div className="adm-layer is-center" onClick={onClose}>
      <form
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
          Delete @{username}?
        </h2>
        <div className="mt-1 text-sm text-ink-soft">
          Their wall, notes, friends and photo are erased for good. Their payment records stay, for the books. This can&rsquo;t be undone.
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <span className="adm-label">Why?</span>
          <div className="adm-chips is-small">
            {reasons.map((r) => (
              <button key={r} type="button" className="adm-chip" aria-pressed={why === r} onClick={() => setWhy(r)}>
                {r}
              </button>
            ))}
          </div>
          <textarea className="adm-input" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Reason" placeholder="Write a reason" />
        </div>
        <div className="mt-4 flex flex-col gap-2">
          <label htmlFor={typeId} className="adm-label">
            Type <b className="adm-users-mono">{username}</b> to confirm
          </label>
          <input id={typeId} className="adm-input adm-users-mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="adm-btn is-quiet" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="adm-btn is-bad" disabled={!ok}>
            Delete account
          </button>
        </div>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------ Icons */

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="adm-users-icon" viewBox="0 0 24 24" aria-hidden>
      {children}
    </svg>
  );
}

const TickIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

const OutIcon = () => (
  <Icon>
    <path d="M14 5h5v5M19 5l-8 8M17 14v4.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5H10" />
  </Icon>
);

const DownloadIcon = () => (
  <Icon>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
  </Icon>
);
