"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useState, useSyncExternalStore } from "react";
import { NOTES, REPORTS, USERS, agoHours, userBy, type AdminNote, type AdminUser } from "./data";
import { act, useAdminState, type AuditEntry } from "./store";
import { Badge, Card, Chips, Confirm, Empty, PageHead, Person, SearchBox, StatusBadge, toast, useUsers } from "./ui";
import "./content.css";

/*
 * Walls & notes: every note on every wall, and every wall. The admin can
 * hide a note (soft: it comes back with Unhide), approve one held for a
 * blocked word, and close a wall for pinning for a while. Deleting a note
 * stays with the wall owner.
 *
 * The store has no field for approved notes or closed walls yet, so both
 * are read back from the audit log, which act() writes for every action.
 */

type Tab = "notes" | "walls";
type NoteFilter = "all" | "reported" | "hidden" | "anonymous" | "held";
type WallFilter = "all" | "closed" | "private";
type WallSort = "visits" | "notes" | "reports";

const APPROVED = "Approved held note";
const HID = "Hid note";
const UNHID = "Unhid note";
const CLOSED = "Closed wall for pinning";
const REOPENED = "Reopened wall";

/** How long a wall can be closed for; 0 means until the admin reopens it. */
const CLOSE_FOR = [
  { label: "24 hours", hours: 24 },
  { label: "3 days", hours: 72 },
  { label: "7 days", hours: 168 },
  { label: "Until I reopen it", hours: 0 },
] as const;
type CloseFor = (typeof CLOSE_FOR)[number]["label"];

/* ------------------------------------------------------------ Helpers */

const clean = (q: string) => q.trim().toLowerCase().replace(/^@/, "");
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One pattern for all blocked words, to mark them in a note. */
function blockedPattern(words: string[]) {
  const list = words.map((w) => w.trim()).filter(Boolean).map(escapeRe);
  return list.length ? new RegExp(`(${list.join("|")})`, "gi") : null;
}

/** The first blocked word in a message, if any (case doesn't matter). */
function heldWord(message: string, words: string[]) {
  const m = message.toLowerCase();
  return words.find((w) => w.trim() && m.includes(w.trim().toLowerCase()));
}

/** Notes the admin approved, from the audit log. */
function approvedNotes(audit: AuditEntry[]) {
  return new Set(audit.filter((e) => e.area === "content" && e.action === APPROVED).map((e) => e.target.replace(/^note /, "")));
}

/** Walls the team closed and when each opens again (Infinity: until reopened), from the audit log. */
function teamClosures(audit: AuditEntry[], now: number) {
  const out = new Map<string, number>();
  const seen = new Set<string>();
  // Newest first: the latest close or reopen for each wall decides.
  for (const e of audit) {
    if (e.area !== "content" || (e.action !== CLOSED && e.action !== REOPENED)) continue;
    const u = e.target.replace(/^@/, "");
    if (seen.has(u)) continue;
    seen.add(u);
    if (e.action === REOPENED) continue;
    const span = CLOSE_FOR.find((c) => e.detail?.startsWith(c.label));
    const until = span && span.hours ? e.at + span.hours * 3600_000 : Infinity;
    if (until > now) out.set(u, until);
  }
  return out;
}

/** "Sat, Dec 14, 3:00 PM" */
const when = (ms: number) => new Date(ms).toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Now, to the minute, kept fresh so timed closures open on their own. */
const subscribeClock = (fn: () => void) => {
  const t = window.setInterval(fn, 30_000);
  return () => window.clearInterval(t);
};
const minuteNow = () => Math.floor(Date.now() / 60_000) * 60_000;
const useNow = () => useSyncExternalStore(subscribeClock, minuteNow, () => 0);

/** Reports about notes on each wall (from the reports inbox and the notes here). */
const WALL_REPORTS = new Map<string, number>();
for (const r of REPORTS) WALL_REPORTS.set(r.wall, (WALL_REPORTS.get(r.wall) ?? 0) + 1);
for (const n of NOTES) if (n.reports) WALL_REPORTS.set(n.wall, (WALL_REPORTS.get(n.wall) ?? 0) + n.reports);

/** Hours since the newest note on each wall. */
const LATEST_NOTE = new Map<string, number>();
for (const n of NOTES) LATEST_NOTE.set(n.wall, Math.min(LATEST_NOTE.get(n.wall) ?? Infinity, n.at));

/** Searchable text for a note: words, wall, sender, id. */
const noteText = (n: AdminNote) => [n.message, n.id, n.wall, userBy(n.wall)?.name, n.sender, userBy(n.sender)?.name].join(" ").toLowerCase();

/* ------------------------------------------------------------ Page */

export function Content() {
  const params = useSearchParams();
  // Start fresh when the address changes (?tab=, ?q=, ?wall=), even if the page stays open.
  return <ContentPage key={params.toString()} params={params} />;
}

function ContentPage({ params }: { params: Pick<URLSearchParams, "get"> }) {
  const [tab, setTab] = useState<Tab>(params.get("tab") === "walls" ? "walls" : "notes");
  // The notes search and wall live here so a wall's "See notes" can set them.
  const [q, setQ] = useState(params.get("q") ?? "");
  const [wall, setWall] = useState(() => {
    const w = clean(params.get("wall") ?? "");
    return userBy(w) ? w : "";
  });

  return (
    <>
      <PageHead kicker="People" title="Walls & notes" sub="Hiding keeps a note so it can come back. Deleting a note is up to the wall owner." />
      <div className="adm-content-tabs">
        <Chips
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: "notes", label: "Notes", count: NOTES.length },
            { value: "walls", label: "Walls", count: USERS.length },
          ]}
        />
      </div>
      {tab === "notes" ? (
        <NotesTab q={q} setQ={setQ} wall={wall} setWall={setWall} />
      ) : (
        <WallsTab
          onSeeNotes={(u) => {
            setWall(u);
            setQ("");
            setTab("notes");
          }}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ Notes */

function NotesTab({ q, setQ, wall, setWall }: { q: string; setQ: (v: string) => void; wall: string; setWall: (v: string) => void }) {
  const s = useAdminState();
  const [filter, setFilter] = useState<NoteFilter>("all");
  const [hiding, setHiding] = useState<AdminNote | null>(null);

  const words = s.settings.blockedWords;
  const pattern = blockedPattern(words);
  const approved = approvedNotes(s.audit);
  const hiddenSet = new Set(s.hiddenNotes);

  // "See notes" on a wall narrows the list to that one wall.
  const rows = (wall ? NOTES.filter((n) => n.wall === wall) : NOTES).map((n) => {
    const word = heldWord(n.message, words);
    const hidden = n.hidden || hiddenSet.has(n.id);
    return { n, word, hidden, approved: !!word && approved.has(n.id), held: !!word && !approved.has(n.id) && !hidden };
  });

  const counts: Record<NoteFilter, number> = {
    all: rows.length,
    reported: rows.filter((r) => r.n.reports > 0).length,
    hidden: rows.filter((r) => r.hidden).length,
    anonymous: rows.filter((r) => r.n.anonymous).length,
    held: rows.filter((r) => r.held).length,
  };

  const query = clean(q);
  const shown = rows
    .filter((r) => {
      if (filter === "reported" && !r.n.reports) return false;
      if (filter === "hidden" && !r.hidden) return false;
      if (filter === "anonymous" && !r.n.anonymous) return false;
      if (filter === "held" && !r.held) return false;
      return !query || noteText(r.n).includes(query);
    })
    .sort((a, b) => (filter === "reported" ? b.n.reports - a.n.reports : 0) || a.n.at - b.n.at);

  const approve = (n: AdminNote, word: string) => {
    act((st) => st, { action: APPROVED, target: `note ${n.id}`, detail: `Held for "${word}", on @${n.wall}'s wall`, area: "content" });
    toast("Approved. The note shows on the wall now.");
  };

  const unhide = (n: AdminNote) => {
    act((st) => ({ ...st, hiddenNotes: st.hiddenNotes.filter((id) => id !== n.id) }), {
      action: UNHID,
      target: `note ${n.id}`,
      detail: `Back on @${n.wall}'s wall`,
      area: "content",
    });
    toast("The note is back on the wall.");
  };

  return (
    <>
      <div className="adm-toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Search words, wall or sender" label="Search notes" />
      </div>
      <div className="adm-toolbar">
        <Chips
          label="Filter notes"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: counts.all },
            { value: "reported", label: "Reported", count: counts.reported },
            { value: "held", label: "Held for review", count: counts.held },
            { value: "hidden", label: "Hidden", count: counts.hidden },
            { value: "anonymous", label: "Anonymous", count: counts.anonymous },
          ]}
        />
      </div>

      {wall && (
        <p className="adm-content-scope">
          <span>
            Only notes on <b>@{wall}</b>&rsquo;s wall
          </span>
          <button type="button" className="adm-content-clear" onClick={() => setWall("")}>
            Show all walls
          </button>
        </p>
      )}

      {filter === "held" && (
        <p className="adm-content-hint">
          <span>Notes with these words wait here before they show:</span>
          {words.length ? words.map((w) => <code key={w}>{w}</code>) : <span>none set</span>}
          <Link href="/admin/settings" className="adm-content-hint-link">
            Change the words
          </Link>
        </p>
      )}

      <p className="adm-content-count" aria-live="polite">
        {shown.length === rows.length ? `${rows.length} notes` : `${shown.length} of ${rows.length} notes`}
        {query && (
          <button type="button" className="adm-content-clear" onClick={() => setQ("")}>
            Clear search
          </button>
        )}
      </p>

      {shown.length === 0 ? (
        <Card>
          <Empty title={filter === "held" ? "Nothing held for review" : "No notes here"}>
            {query ? "Try another word, wall or sender." : filter === "all" ? (wall ? "No one has pinned on this wall yet." : "Notes will show here as people pin them.") : "Good news: nothing to look at."}
          </Empty>
        </Card>
      ) : (
        <ul className="adm-content-list">
          {shown.map(({ n, word, hidden, held, approved: ok }) => (
            <li key={n.id} className={`adm-content-item${hidden ? " is-hidden" : ""}${held ? " is-held" : ""}`}>
              <div className="adm-content-paper">
                <blockquote className="adm-note adm-content-note">
                  <Marked text={n.message} pattern={pattern} />
                  <small>
                    {agoHours(n.at)} · <span className="font-mono">{n.id}</span>
                  </small>
                </blockquote>
                {hidden && (
                  <span className="adm-content-stamp" aria-hidden>
                    Hidden
                  </span>
                )}
              </div>

              <div className="adm-content-meta">
                <div className="adm-content-badges">
                  {held && <Badge tone="warn">Held for review: &ldquo;{word}&rdquo;</Badge>}
                  {ok && !hidden && <Badge tone="ok">Approved</Badge>}
                  {hidden && <Badge tone="muted">Hidden by the team</Badge>}
                  {n.reports > 0 && (
                    <Badge tone="bad">
                      {n.reports} {n.reports === 1 ? "report" : "reports"}
                    </Badge>
                  )}
                  {!held && !hidden && !ok && !n.reports && <Badge tone="ok">On the wall</Badge>}
                </div>

                <dl className="adm-content-who">
                  <div>
                    <dt className="adm-label">On the wall of</dt>
                    <dd>
                      <Person username={n.wall} />
                    </dd>
                  </div>
                  <div>
                    <dt className="adm-label">Pinned by</dt>
                    <dd>
                      <Person username={n.sender} />
                      {n.anonymous && <Badge tone="info">Anonymous to everyone else</Badge>}
                    </dd>
                  </div>
                </dl>

                <div className="adm-content-actions">
                  {held && word && (
                    <button type="button" className="adm-btn is-ember is-small" onClick={() => approve(n, word)}>
                      Approve
                    </button>
                  )}
                  {hidden ? (
                    <button type="button" className="adm-btn is-small" onClick={() => unhide(n)}>
                      Unhide
                    </button>
                  ) : (
                    <button type="button" className="adm-btn is-quiet is-small" onClick={() => setHiding(n)}>
                      Hide
                    </button>
                  )}
                  <OpenWall username={n.wall} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {hiding && (
        <Confirm
          title="Hide this note?"
          tone="bad"
          confirm="Hide note"
          body={
            <>
              <p>
                It comes off @{hiding.wall}&rsquo;s wall for everyone. It isn&rsquo;t deleted: you can unhide it any time.
              </p>
              <blockquote className="adm-note adm-content-note is-quote">{hiding.message}</blockquote>
            </>
          }
          reason="Why hide it?"
          reasons={["Hurtful or bullying", "Shares private info", "Spam or a scam", "Breaks the rules"]}
          onConfirm={(why) => {
            const n = hiding;
            act((st) => ({ ...st, hiddenNotes: st.hiddenNotes.includes(n.id) ? st.hiddenNotes : [...st.hiddenNotes, n.id] }), {
              action: HID,
              target: `note ${n.id}`,
              detail: `${why} (on @${n.wall}'s wall)`,
              area: "content",
            });
            toast("Note hidden. You can unhide it any time.");
          }}
          onClose={() => setHiding(null)}
        />
      )}
    </>
  );
}

/** A note's words with the blocked ones marked. */
function Marked({ text, pattern }: { text: string; pattern: RegExp | null }) {
  if (!pattern) return <>{text}</>;
  // Split with a capture group: the matches land on the odd places.
  return (
    <>
      {text.split(pattern).map((part, i) =>
        i % 2 ? (
          <mark key={i} className="adm-content-mark">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/* ------------------------------------------------------------ Walls */

function WallsTab({ onSeeNotes }: { onSeeNotes: (username: string) => void }) {
  const s = useAdminState();
  const users = useUsers();
  const now = useNow();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<WallFilter>("all");
  const [sort, setSort] = useState<WallSort>("visits");
  const [closing, setClosing] = useState<AdminUser | null>(null);
  const [span, setSpan] = useState<CloseFor>("24 hours");

  const closures = teamClosures(s.audit, now);
  const rows = users.map((u) => ({
    u,
    reports: WALL_REPORTS.get(u.username) ?? 0,
    last: Math.min(u.lastSeen, LATEST_NOTE.get(u.username) ?? Infinity),
    until: closures.get(u.username),
  }));

  const counts: Record<WallFilter, number> = {
    all: rows.length,
    closed: rows.filter((r) => r.until || r.u.closed).length,
    private: rows.filter((r) => r.u.private).length,
  };

  const query = clean(q);
  const shown = rows
    .filter((r) => {
      if (filter === "closed" && !(r.until || r.u.closed)) return false;
      if (filter === "private" && !r.u.private) return false;
      return !query || `${r.u.username} ${r.u.name} ${r.u.city}`.toLowerCase().includes(query);
    })
    .sort((a, b) => (sort === "visits" ? b.u.visits - a.u.visits : sort === "notes" ? b.u.notesOnWall - a.u.notesOnWall : b.reports - a.reports || b.u.visits - a.u.visits));

  const reopen = (u: AdminUser) => {
    act((st) => st, { action: REOPENED, target: `@${u.username}`, detail: "Open for pinning again", area: "content" });
    toast(`@${u.username}'s wall is open for pinning again.`);
  };

  return (
    <>
      <Card>
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search name, @username or city" label="Search walls" />
        </div>
        <div className="adm-toolbar adm-content-wall-tools">
          <Chips
            label="Filter walls"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All", count: counts.all },
              { value: "closed", label: "Closed", count: counts.closed },
              { value: "private", label: "Private", count: counts.private },
            ]}
          />
          <div className="adm-content-sort">
            <span className="adm-label" aria-hidden>
              Sort
            </span>
            <Chips
              label="Sort walls by"
              value={sort}
              onChange={setSort}
              options={[
                { value: "visits", label: "Visits" },
                { value: "notes", label: "Notes" },
                { value: "reports", label: "Reports" },
              ]}
            />
          </div>
        </div>

        {shown.length === 0 ? (
          <Empty title="No walls here">{query ? "Try another name or @username." : "Nothing matches this filter."}</Empty>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table adm-content-walls">
              <caption className="sr-only">Walls, sorted by {sort}</caption>
              <thead>
                <tr>
                  <th scope="col">Wall</th>
                  <th scope="col" className="is-num">
                    Notes
                  </th>
                  <th scope="col" className="is-num">
                    Visits
                  </th>
                  <th scope="col">Size</th>
                  <th scope="col" className="is-num">
                    Reports
                  </th>
                  <th scope="col">Last active</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ u, reports, last, until }) => (
                  <tr key={u.username} className={until ? "is-closed" : undefined}>
                    <td className="adm-content-cell-wall">
                      <Person username={u.username} size={32} />
                      {(u.private || u.closed || until || u.status !== "active") && (
                        <div className="adm-content-wall-badges">
                          {until && <Badge tone="warn">{until === Infinity ? "Closed by the team" : `Closed till ${when(until)}`}</Badge>}
                          {u.closed && <Badge tone="muted">Closed by owner</Badge>}
                          {u.private && <Badge tone="muted">Private</Badge>}
                          {u.status !== "active" && <StatusBadge status={u.status} />}
                        </div>
                      )}
                    </td>
                    <td className="is-num" data-label="Notes">
                      {u.notesOnWall.toLocaleString("en-US")}
                    </td>
                    <td className="is-num" data-label="Visits">
                      {u.visits.toLocaleString("en-US")}
                    </td>
                    <td data-label="Size" className="adm-content-cell-size">
                      <WallSize extensions={u.extensions} />
                    </td>
                    <td className="is-num" data-label="Reports">
                      {reports ? <Badge tone="bad">{reports}</Badge> : <span className="text-ink-soft">0</span>}
                    </td>
                    <td data-label="Last active" className="whitespace-nowrap">
                      {agoHours(last)}
                    </td>
                    <td className="adm-content-cell-actions">
                      <div className="adm-content-row-actions">
                        <button type="button" className="adm-btn is-quiet is-small" onClick={() => onSeeNotes(u.username)}>
                          See notes
                        </button>
                        <OpenWall username={u.username} />
                        <Link className="adm-btn is-quiet is-small" href={`/admin/users?u=${encodeURIComponent(u.username)}`}>
                          Open user
                        </Link>
                        {until ? (
                          <button type="button" className="adm-btn is-small" onClick={() => reopen(u)}>
                            Reopen pinning
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="adm-btn is-quiet is-small"
                            disabled={u.closed}
                            title={u.closed ? "The owner already closed this wall" : "No new notes until it opens again"}
                            onClick={() => {
                              setSpan("24 hours");
                              setClosing(u);
                            }}
                          >
                            Close pinning
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {closing && (
        <Confirm
          title={`Close @${closing.username}'s wall?`}
          confirm="Close wall"
          body={
            <>
              <p>No one can pin new notes until it opens again. Notes already there stay, and people can still visit.</p>
              <div className="adm-content-span">
                <span className="adm-label">For how long</span>
                <Chips label="For how long" value={span} onChange={setSpan} options={CLOSE_FOR.map((c) => ({ value: c.label, label: c.label }))} />
              </div>
            </>
          }
          reason="Why close it?"
          reasons={["A pile-on of mean notes", "A wave of spam", "The owner asked us", "While we look into reports"]}
          onConfirm={(why) => {
            const u = closing;
            act((st) => st, { action: CLOSED, target: `@${u.username}`, detail: `${span} · ${why}`, area: "content" });
            toast(span === "Until I reopen it" ? `@${u.username}'s wall is closed for pinning.` : `@${u.username}'s wall is closed for ${span}.`);
          }}
          onClose={() => setClosing(null)}
        />
      )}
    </>
  );
}

/** Wall size as squares: the free one, then each Wall+ extension. */
function WallSize({ extensions }: { extensions: number }) {
  const squares = 1 + extensions;
  return (
    <span className="adm-content-size">
      <span className="adm-content-squares" aria-hidden>
        {Array.from({ length: squares }, (_, i) => (
          <i key={i} className={i ? "is-ext" : undefined} />
        ))}
      </span>
      <span>
        <b>
          {squares} {squares === 1 ? "square" : "squares"}
        </b>
        <small>{(1200 * squares).toLocaleString("en-US")} × 1,200 px</small>
      </span>
    </span>
  );
}

/** Opens someone's wall in a new tab. */
function OpenWall({ username }: { username: string }) {
  return (
    <a className="adm-btn is-quiet is-small" href={`/w/${encodeURIComponent(username)}`} target="_blank" rel="noopener noreferrer">
      Open wall
      <svg className="adm-content-ext" viewBox="0 0 24 24" aria-hidden>
        <path d="M14 5h5v5" />
        <path d="M19 5l-8 8" />
        <path d="M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
      </svg>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
