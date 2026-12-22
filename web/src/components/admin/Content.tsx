"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { agoMs } from "./data";
import { send, short, toNotes, toWalls, useLive, type LiveNote, type LiveWall, type NoteFilter, type NoteList, type WallList } from "./live";
import { Badge, Card, Chips, Confirm, Empty, Loading, PageHead, Person, SearchBox, StatusBadge, toast } from "./ui";
import "./content.css";

/*
 * Walls & notes: every note on every wall, and every wall. The admin can
 * hide a note (soft: it comes back with Unhide), approve one held for a
 * blocked word, and close a wall for pinning for a while. Deleting a note
 * stays with the wall owner. Notes are searched and filtered by the API, a
 * page at a time; walls come whole and are filtered here.
 */

type Tab = "notes" | "walls";
type WallFilter = "all" | "closed" | "private";
type WallSort = "notes" | "reports" | "active";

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

/** "Sat, Dec 14, 3:00 PM" */
const when = (ms: number) => new Date(ms).toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const PAGE = 50;

/** What was typed, once the typing pauses. */
function useSettled(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), 300);
    return () => window.clearTimeout(t);
  }, [value]);
  return settled;
}

/* ------------------------------------------------------------ Page */

const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export function Content() {
  const params = useSearchParams();
  // Start fresh when the address changes (?tab=, ?q=, ?wall=), even if the page stays open.
  return <ContentPage key={params.toString()} params={params} />;
}

function ContentPage({ params }: { params: Pick<URLSearchParams, "get"> }) {
  const [tab, setTab] = useState<Tab>(params.get("tab") === "walls" ? "walls" : "notes");
  // The notes search and wall live here so a wall's "See notes" can set them.
  const [q, setQ] = useState(params.get("q") ?? "");
  const [wall, setWall] = useState(() => clean(params.get("wall") ?? ""));

  return (
    <>
      <PageHead kicker="People" title="Walls & notes" sub="Hiding keeps a note so it can come back. Deleting a note is up to the wall owner." />
      <div className="adm-content-tabs">
        <Chips
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: "notes", label: "Notes" },
            { value: "walls", label: "Walls" },
          ]}
        />
      </div>
      {tab === "notes" ? (
        <NotesTab first={params.get("filter") === "held" ? "held" : "all"} q={q} setQ={setQ} wall={wall} setWall={setWall} />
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

function NotesTab({ first, q, setQ, wall, setWall }: { first: NoteFilter; q: string; setQ: (v: string) => void; wall: string; setWall: (v: string) => void }) {
  const [filter, setFilter] = useState<NoteFilter>(first);
  const [hiding, setHiding] = useState<LiveNote | null>(null);
  const [take, setTake] = useState(PAGE);
  const query = clean(useSettled(q));

  const { data, error, load } = useLive<NoteList, NoteList>(`/content/notes?${new URLSearchParams({ filter, q: query, wall, take: String(take) })}`, toNotes);
  const counts = data?.counts;
  const words = data?.words ?? [];
  const pattern = blockedPattern(words);
  const shown = data?.notes ?? [];

  /** Do something to a note, then see how things stand. */
  const change = async (n: LiveNote, action: "hide" | "unhide" | "approve", done: string, body = {}) => {
    if (await send(`/content/notes/${n.id}/${action}`, body)) toast(done);
    await load();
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
          onChange={(f) => {
            setFilter(f);
            setTake(PAGE);
          }}
          options={[
            { value: "all", label: "All", count: counts?.all },
            { value: "reported", label: "Reported", count: counts?.reported },
            { value: "held", label: "Held for review", count: counts?.held },
            { value: "hidden", label: "Hidden", count: counts?.hidden },
            { value: "anonymous", label: "Anonymous", count: counts?.anonymous },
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
        {data && (shown.length === data.total ? plural(data.total, "note") : `${shown.length} of ${plural(data.total, "note")}`)}
        {query && (
          <button type="button" className="adm-content-clear" onClick={() => setQ("")}>
            Clear search
          </button>
        )}
      </p>

      {data && error && (
        <p className="adm-content-hint" role="alert">
          {error}
        </p>
      )}

      {!data ? (
        <Loading error={error} onRetry={load} />
      ) : shown.length === 0 ? (
        <Card>
          <Empty title={filter === "held" ? "Nothing held for review" : "No notes here"}>
            {query ? "Try another word, wall or sender." : filter === "all" ? (wall ? "No one has pinned on this wall yet." : "Notes will show here as people pin them.") : "Good news: nothing to look at."}
          </Empty>
        </Card>
      ) : (
        <ul className="adm-content-list">
          {shown.map((n) => {
            const hidden = n.state === "hidden";
            const held = n.state === "held";
            return (
              <li key={n.id} className={`adm-content-item${hidden ? " is-hidden" : ""}${held ? " is-held" : ""}`}>
                <div className="adm-content-paper">
                  <blockquote className="adm-note adm-content-note">
                    <Marked text={n.message} pattern={pattern} />
                    <small>
                      {agoMs(n.at)} · <span className="font-mono">{short(n.id)}</span>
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
                    {held && <Badge tone="warn">Held for review: &ldquo;{n.heldFor}&rdquo;</Badge>}
                    {n.approved && n.state === "up" && <Badge tone="ok">Approved</Badge>}
                    {hidden && <Badge tone="muted">{n.removedBy ? "Removed over a report" : "Hidden by the team"}</Badge>}
                    {n.state === "gone" && <Badge tone="muted">Taken down by the owner</Badge>}
                    {n.reports > 0 && (
                      <Badge tone="bad">
                        {n.reports} {n.reports === 1 ? "report" : "reports"}
                      </Badge>
                    )}
                    {n.state === "up" && !n.approved && !n.reports && <Badge tone="ok">On the wall</Badge>}
                  </div>

                  <dl className="adm-content-who">
                    <div>
                      <dt className="adm-label">On the wall of</dt>
                      <dd>
                        <Person person={n.wall} />
                      </dd>
                    </div>
                    <div>
                      <dt className="adm-label">Pinned by</dt>
                      <dd>
                        <Person person={n.sender} />
                        {n.signedAs && <span className="text-sm text-ink-soft">Signed “{n.signedAs}”</span>}
                        {n.anonymous && <Badge tone="info">Anonymous to everyone else</Badge>}
                      </dd>
                    </div>
                  </dl>

                  <div className="adm-content-actions">
                    {held && (
                      <button type="button" className="adm-btn is-ember is-small" onClick={() => void change(n, "approve", "Approved. The note shows on the wall now.")}>
                        Approve
                      </button>
                    )}
                    {hidden && n.removedBy && (
                      <Link href={`/admin/reports?r=${n.removedBy}`} className="adm-btn is-small">
                        Open report
                      </Link>
                    )}
                    {hidden && !n.removedBy && (
                      <button type="button" className="adm-btn is-small" onClick={() => void change(n, "unhide", "The note is back on the wall.")}>
                        Unhide
                      </button>
                    )}
                    {(n.state === "up" || held) && (
                      <button type="button" className="adm-btn is-quiet is-small" onClick={() => setHiding(n)}>
                        Hide
                      </button>
                    )}
                    <OpenWall username={n.wall.username} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data && shown.length < data.total && (
        <div className="mt-4 text-center">
          {shown.length < 1000 ? (
            <button type="button" className="adm-btn is-quiet" onClick={() => setTake(shown.length + PAGE)}>
              Show more ({data.total - shown.length} left)
            </button>
          ) : (
            <p className="text-sm text-ink-soft">These are the first 1,000. Search to find the rest.</p>
          )}
        </div>
      )}

      {hiding && (
        <Confirm
          title="Hide this note?"
          tone="bad"
          confirm="Hide note"
          body={
            <>
              <p>
                It comes off @{hiding.wall.username}&rsquo;s wall for everyone. It isn&rsquo;t deleted: you can unhide it any time.
              </p>
              <blockquote className="adm-note adm-content-note is-quote">{hiding.message}</blockquote>
            </>
          }
          reason="Why hide it?"
          reasons={["Hurtful or bullying", "Shares private info", "Spam or a scam", "Breaks the rules"]}
          onConfirm={(why) => void change(hiding, "hide", "Note hidden. You can unhide it any time.", { why })}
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
  const { data, error, load } = useLive<WallList, WallList>("/content/walls", toWalls);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<WallFilter>("all");
  const [sort, setSort] = useState<WallSort>("notes");
  const [closing, setClosing] = useState<LiveWall | null>(null);
  const [span, setSpan] = useState<CloseFor>("24 hours");
  if (!data) return <Loading error={error} onRetry={load} />;

  const rows = data.walls;
  const counts: Record<WallFilter, number> = {
    all: rows.length,
    closed: rows.filter((w) => w.team || w.closed).length,
    private: rows.filter((w) => w.private).length,
  };

  const query = clean(q);
  const shown = rows
    .filter((w) => {
      if (filter === "closed" && !(w.team || w.closed)) return false;
      if (filter === "private" && !w.private) return false;
      return !query || `${w.owner.username} ${w.owner.name}`.toLowerCase().includes(query);
    })
    .sort((a, b) => (sort === "active" ? b.activeAt - a.activeAt : sort === "notes" ? b.notes - a.notes : b.reports - a.reports || b.notes - a.notes));

  const reopen = async ({ owner }: LiveWall) => {
    if (await send(`/content/walls/${owner.username}/reopen`)) toast(`@${owner.username}'s wall is open for pinning again.`);
    await load();
  };

  return (
    <>
      <Card>
        <div className="adm-toolbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search name or @username" label="Search walls" />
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
                { value: "notes", label: "Notes" },
                { value: "reports", label: "Reports" },
                { value: "active", label: "Last active" },
              ]}
            />
          </div>
        </div>

        {shown.length === 0 ? (
          <Empty title="No walls here">{query ? "Try another name or @username." : "Nothing matches this filter."}</Empty>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table adm-content-walls">
              <caption className="sr-only">Walls, sorted by {sort === "active" ? "last active" : sort}</caption>
              <thead>
                <tr>
                  <th scope="col">Wall</th>
                  <th scope="col" className="is-num">
                    Notes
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
                {shown.map((w) => {
                  const { owner: u, team } = w;
                  return (
                    <tr key={u.username} className={team ? "is-closed" : undefined}>
                      <td className="adm-content-cell-wall">
                        <Person person={u} size={32} />
                        {(w.private || w.closed || team || u.status !== "active") && (
                          <div className="adm-content-wall-badges">
                            {team && <Badge tone="warn">{team.until ? `Closed till ${when(team.until)}` : "Closed by the team"}</Badge>}
                            {w.closed && <Badge tone="muted">Closed by owner</Badge>}
                            {w.private && <Badge tone="muted">Private</Badge>}
                            {u.status !== "active" && <StatusBadge status={u.status} />}
                          </div>
                        )}
                      </td>
                      <td className="is-num" data-label="Notes">
                        {w.notes.toLocaleString("en-US")}
                      </td>
                      <td data-label="Size" className="adm-content-cell-size">
                        <WallSize extensions={w.extensions} />
                      </td>
                      <td className="is-num" data-label="Reports">
                        {w.reports ? <Badge tone="bad">{w.reports}</Badge> : <span className="text-ink-soft">0</span>}
                      </td>
                      <td data-label="Last active" className="whitespace-nowrap">
                        {agoMs(w.activeAt)}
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
                          {team ? (
                            <button type="button" className="adm-btn is-small" onClick={() => void reopen(w)}>
                              Reopen pinning
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="adm-btn is-quiet is-small"
                              disabled={w.closed}
                              title={w.closed ? "The owner already closed this wall" : "No new notes until it opens again"}
                              onClick={() => {
                                setSpan("24 hours");
                                setClosing(w);
                              }}
                            >
                              Close pinning
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {closing && (
        <Confirm
          title={`Close @${closing.owner.username}'s wall?`}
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
          onConfirm={async (why) => {
            const { username } = closing.owner;
            const hours = CLOSE_FOR.find((c) => c.label === span)?.hours;
            if (await send(`/content/walls/${username}/close`, { hours, why })) toast(hours ? `@${username}'s wall is closed for ${span}.` : `@${username}'s wall is closed for pinning.`);
            await load();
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
