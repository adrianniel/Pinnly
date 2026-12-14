"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Feedback, FeedbackKind } from "../wall/Feedback";
import { agoMs, allFeedback, userBy, type AdminFeedback } from "./data";
import { act, useAdminState, type AdminState } from "./store";
import { Badge, Card, Chips, Drawer, Empty, PageHead, Person, SearchBox, Split, Stat, toast, type Tone } from "./ui";
import "./feedback.css";

/*
 * The inbox for Feedback & suggestions, sent from the site menu. Opening one
 * marks it read; the team sets where it stands (planned, fixed, closed) and
 * writes back when the sender said that's okay. Every change goes through
 * act(), so it lands in the audit log. ?f=<id> opens one directly.
 */

type Status = Feedback["status"];

const KIND: Record<FeedbackKind, { label: string; tone: Tone }> = {
  suggestion: { label: "Suggestion", tone: "info" },
  problem: { label: "Something's wrong", tone: "bad" },
  other: { label: "Other", tone: "muted" },
};
const KINDS = Object.keys(KIND) as FeedbackKind[];

const STATUS: Record<Status, { label: string; tone: Tone; hint: string }> = {
  new: { label: "New", tone: "ember", hint: "Not read yet" },
  read: { label: "Read", tone: "muted", hint: "Seen, nothing decided yet" },
  planned: { label: "Planned", tone: "info", hint: "We'll make it" },
  fixed: { label: "Fixed", tone: "ok", hint: "Done or fixed" },
  closed: { label: "Closed", tone: "muted", hint: "Nothing more to do" },
};
const STATUSES = Object.keys(STATUS) as Status[];
/** What the team can set it to (new only comes from the sender). */
const SET_TO: Status[] = ["read", "planned", "fixed", "closed"];

/** Topics, found by plain keywords in the message. One message can fit more than one. */
const TOPICS: { id: string; label: string; match: RegExp }[] = [
  { id: "dark", label: "Dark mode", match: /\bdark\b|night mode|night owl/i },
  { id: "notes", label: "Notes and what you can pin", match: /\bnotes?\b|\bpin(s|ned|ning)?\b|\bsongs?\b|\bvoice\b|schedul|sticker|\bgifs?\b/i },
  { id: "price", label: "Prices, Reveal and Wall+", match: /price|cheap|expensive|discount|₱|\bpesos?\b|\bpay|\breveal|wall\+|extension/i },
  { id: "photos", label: "Photos and snapshots", match: /photo|image|picture|upload|snapshot/i },
  { id: "speed", label: "Speed", match: /\bslow|\blag|speed|\bfreez|crash/i },
  { id: "account", label: "Account and log in", match: /\baccount\b|password|log ?in|sign ?(in|up)\b|\bemail\b/i },
];

/* ------------------------------------------------------------ Helpers */

const statusIn = (s: AdminState, f: AdminFeedback): Status => s.feedback[f.id]?.status ?? f.status;
const replyIn = (s: AdminState, f: AdminFeedback) => s.feedback[f.id]?.reply;

const withStatus = (s: AdminState, ids: string[], status: Status): AdminState => ({
  ...s,
  feedback: ids.reduce((all, id) => ({ ...all, [id]: { ...all[id], status } }), s.feedback),
});

/** Feedback sent on this device has a long id; keep the log short. */
const short = (id: string) => (id.length > 8 ? id.slice(0, 8) : id);
const clip = (text: string, n = 60) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const firstName = (username: string) => userBy(username)?.name.split(" ")[0] ?? username;

/** Midnight on the 1st of this month. */
function monthStart() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d;
}

const fullDate = (at: number) =>
  new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Sample feedback plus what was sent on this device; localStorage, so after mount. */
function useFeedback() {
  const [list, setList] = useState<AdminFeedback[] | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    setList(allFeedback());
    // Feedback sent from another tab shows up here too.
    const onStorage = (e: StorageEvent) => {
      if (e.key === "pinnly:feedback") setList(allFeedback());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return list;
}

/* ------------------------------------------------------------ Page */

export function FeedbackInbox() {
  const state = useAdminState();
  const list = useFeedback();
  const router = useRouter();
  const openId = useSearchParams().get("f");
  const [status, setStatus] = useState<Status | "all">("new");
  const [kind, setKind] = useState<FeedbackKind | "all">("all");
  const [topic, setTopic] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const items = list ?? [];
  const open = items.find((f) => f.id === openId) ?? null;

  const openItem = useCallback((id: string) => router.replace(`/admin/feedback?f=${encodeURIComponent(id)}`, { scroll: false }), [router]);
  const close = useCallback(() => router.replace("/admin/feedback", { scroll: false }), [router]);

  // Opening a new one marks it read (a link with ?f= counts too). The ref keeps
  // it to one log line, even when React runs the effect twice in dev.
  const markedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open || statusIn(state, open) !== "new" || markedRef.current === open.id) return;
    markedRef.current = open.id;
    act((s) => withStatus(s, [open.id], "read"), { action: "Read feedback", target: `feedback ${short(open.id)}`, detail: clip(open.message), area: "feedback" });
  }, [open, state]);

  /* Counts */
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;
  for (const f of items) byStatus[statusIn(state, f)]++;
  // Dates only once the list is in (client), so the server render never reads the clock or locale.
  const since = list ? monthStart() : null;
  const thisMonth = since ? items.filter((f) => f.at >= since.getTime()).length : 0;
  const canReply = items.filter((f) => f.reply);
  const replied = canReply.filter((f) => replyIn(state, f)).length;
  const waiting = canReply.filter((f) => !replyIn(state, f) && statusIn(state, f) !== "closed").length;

  const topics = TOPICS.map((t) => ({ ...t, items: items.filter((f) => t.match.test(f.message)) }))
    .filter((t) => t.items.length > 0)
    .sort((a, b) => b.items.length - a.items.length)
    .slice(0, 5);
  const topTopic = Math.max(1, ...topics.map((t) => t.items.length));
  const activeTopic = TOPICS.find((t) => t.id === topic);

  /* Filters */
  const needle = q.trim().toLowerCase();
  const inStatus = items.filter((f) => status === "all" || statusIn(state, f) === status);
  const matches = (f: AdminFeedback) =>
    (kind === "all" || f.kind === kind) &&
    (!activeTopic || activeTopic.match.test(f.message)) &&
    (!needle || [f.message, f.username, userBy(f.username)?.name ?? "", f.page].some((s) => s.toLowerCase().includes(needle)));
  // The open one stays in place, even once it no longer fits the filter (a new one turns read).
  const shown = items.filter((f) => f.id === openId || ((status === "all" || statusIn(state, f) === status) && matches(f)));
  const at = shown.findIndex((f) => f.id === openId);

  const markAllRead = () => {
    const ids = items.filter((f) => statusIn(state, f) === "new").map((f) => f.id);
    if (!ids.length) return;
    act((s) => withStatus(s, ids, "read"), { action: "Marked all feedback read", target: "feedback", detail: plural(ids.length, "message"), area: "feedback" });
    toast(`${plural(ids.length, "message")} marked read`);
  };

  const clearFilters = () => {
    setStatus("all");
    setKind("all");
    setTopic(null);
    setQ("");
  };

  return (
    <>
      <PageHead
        kicker="People"
        title="Feedback & suggestions"
        sub="What people sent from the menu. Read it, decide what to do, and write back."
        actions={
          <button type="button" className="adm-btn is-quiet" onClick={markAllRead} disabled={byStatus.new === 0}>
            Mark all as read
          </button>
        }
      />

      <div className="adm-grid is-stats">
        <Stat label="New" value={byStatus.new} tone="ember" hint="Waiting to be read" />
        <Stat label="Planned" value={byStatus.planned} tone="info" hint="On the list to make" />
        <Stat label="Fixed" value={byStatus.fixed} tone="ok" hint="Done, or fixed" />
        <Stat label="This month" value={thisMonth} hint={since ? `Since ${since.toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${items.length} in all` : "Since the 1st"} />
      </div>

      <div className="adm-grid is-2">
        <Card title="By kind">
          <Split parts={KINDS.map((k) => ({ label: KIND[k].label, value: items.filter((f) => f.kind === k).length, tone: KIND[k].tone }))} />
          <dl className="adm-dl mt-5">
            <dt>Said we can reply</dt>
            <dd>{canReply.length}</dd>
            <dt>Replied to</dt>
            <dd>{replied}</dd>
            <dt>Waiting on a reply</dt>
            <dd className={waiting ? "adm-feedback-due" : ""}>{waiting}</dd>
          </dl>
        </Card>

        <Card title="Most asked about" aside={<span className="adm-kicker">By keyword</span>}>
          {topics.length === 0 ? (
            <p className="text-sm text-ink-soft">Nothing stands out yet. Topics show here once a few messages share the same words.</p>
          ) : (
            <>
              <ul className="adm-feedback-topics">
                {topics.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className="adm-feedback-topic"
                      aria-pressed={topic === t.id}
                      onClick={() => {
                        setTopic(topic === t.id ? null : t.id);
                        setStatus("all");
                      }}
                    >
                      <span className="adm-feedback-topic-row">
                        <b>{t.label}</b>
                        <span className="adm-feedback-topic-count">{t.items.length}</span>
                      </span>
                      <span className="adm-feedback-topic-bar" aria-hidden>
                        <i style={{ width: `${(t.items.length / topTopic) * 100}%` }} />
                      </span>
                      <span className="adm-feedback-topic-quote">&ldquo;{clip(t.items[0].message, 70)}&rdquo;</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-soft">Found by matching words in the messages. One message can count in more than one topic. Tap one to see them.</p>
            </>
          )}
        </Card>
      </div>

      <Card title="Inbox" aside={list && <span className="adm-kicker">{plural(shown.length, "message")}</span>}>
        <div className="adm-feedback-filters">
          <Chips
            label="Status"
            value={status}
            onChange={setStatus}
            options={[...STATUSES.map((s) => ({ value: s, label: STATUS[s].label, count: byStatus[s] })), { value: "all" as const, label: "All", count: items.length }]}
          />
          <div className="adm-toolbar">
            <Chips
              label="Kind"
              value={kind}
              onChange={setKind}
              options={[
                { value: "all" as const, label: "All kinds" },
                ...KINDS.map((k) => ({ value: k, label: KIND[k].label, count: inStatus.filter((f) => f.kind === k).length })),
              ]}
            />
            <SearchBox value={q} onChange={setQ} placeholder="Search messages, people, pages" />
          </div>
          {activeTopic && (
            <p className="adm-feedback-topic-on">
              <span>
                Topic: <b>{activeTopic.label}</b>
              </span>
              <button type="button" className="adm-btn is-quiet is-small" onClick={() => setTopic(null)}>
                Clear topic
              </button>
            </p>
          )}
        </div>

        {!list ? (
          <p className="py-8 text-center text-sm text-ink-soft">Loading feedback…</p>
        ) : shown.length === 0 ? (
          <Empty title={status === "new" && !needle && kind === "all" && !activeTopic ? "All caught up" : "Nothing here"}>
            {status === "new" && !needle && kind === "all" && !activeTopic ? "There's nothing new to read. " : "No feedback fits these filters. "}
            <button type="button" className="adm-feedback-link" onClick={clearFilters}>
              See all feedback
            </button>
          </Empty>
        ) : (
          <ul className="adm-feedback-list">
            {shown.map((f) => (
              <Row key={f.id} f={f} status={statusIn(state, f)} replied={!!replyIn(state, f)} isOpen={f.id === openId} onOpen={openItem} />
            ))}
          </ul>
        )}
      </Card>

      {open && (
        <FeedbackDrawer
          f={open}
          status={statusIn(state, open)}
          reply={replyIn(state, open)}
          onClose={close}
          newer={at > 0 ? () => openItem(shown[at - 1].id) : undefined}
          older={at >= 0 && at < shown.length - 1 ? () => openItem(shown[at + 1].id) : undefined}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ List row */

function Row({ f, status, replied, isOpen, onOpen }: { f: AdminFeedback; status: Status; replied: boolean; isOpen: boolean; onOpen: (id: string) => void }) {
  return (
    <li className={`adm-feedback-item ${status === "new" ? "is-new" : ""} ${isOpen ? "is-open" : ""}`}>
      <div className="adm-feedback-top">
        <Badge tone={KIND[f.kind].tone}>{KIND[f.kind].label}</Badge>
        <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
        {f.reply && <Badge tone="muted">Can reply</Badge>}
        {replied && (
          <span className="adm-feedback-replied">
            <ReplyIcon /> Replied
          </span>
        )}
        <time className="adm-feedback-time" dateTime={new Date(f.at).toISOString()} title={fullDate(f.at)}>
          {agoMs(f.at)}
        </time>
      </div>
      <button type="button" className="adm-feedback-open" onClick={() => onOpen(f.id)} aria-label={`Open: ${clip(f.message, 80)}`}>
        <span className="adm-feedback-msg">{f.message}</span>
      </button>
      <div className="adm-feedback-foot">
        <Person username={f.username} size={24} />
        <span className="adm-feedback-page">from {f.page}</span>
      </div>
    </li>
  );
}

/* ------------------------------------------------------------ Drawer */

function FeedbackDrawer({
  f,
  status,
  reply,
  onClose,
  newer,
  older,
}: {
  f: AdminFeedback;
  status: Status;
  reply?: string;
  onClose: () => void;
  newer?: () => void;
  older?: () => void;
}) {
  const setStatus = (next: Status) => {
    if (next === status) return;
    act((s) => withStatus(s, [f.id], next), {
      action: `Marked feedback ${STATUS[next].label.toLowerCase()}`,
      target: `feedback ${short(f.id)}`,
      detail: clip(f.message),
      area: "feedback",
    });
    toast(`Marked ${STATUS[next].label.toLowerCase()}`);
  };

  return (
    <Drawer
      title={KIND[f.kind].label}
      kicker={`Feedback · ${short(f.id)}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="adm-btn is-quiet is-small" onClick={newer} disabled={!newer}>
            ← Newer
          </button>
          <button type="button" className="adm-btn is-quiet is-small" onClick={older} disabled={!older}>
            Older →
          </button>
          <button type="button" className="adm-btn is-small ml-auto" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="flex flex-wrap gap-1.5">
        <Badge tone={KIND[f.kind].tone}>{KIND[f.kind].label}</Badge>
        <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
        {f.reply ? <Badge tone="muted">Can reply</Badge> : <Badge tone="muted">No contact</Badge>}
      </div>

      <blockquote className="adm-note is-paper adm-feedback-full">
        {f.message}
        <small>{plural(f.message.length, "character")}</small>
      </blockquote>

      <dl className="adm-dl adm-feedback-dl">
        <dt>From</dt>
        <dd>
          <Person username={f.username} size={24} />
        </dd>
        <dt>Sent from</dt>
        <dd>
          <Link href={f.page} target="_blank" rel="noopener" className="adm-feedback-link font-mono text-xs">
            {f.page}
          </Link>
        </dd>
        <dt>Sent</dt>
        <dd>
          {fullDate(f.at)} <span className="font-normal text-ink-soft">· {agoMs(f.at)}</span>
        </dd>
        <dt>May we reply?</dt>
        <dd>{f.reply ? "Yes" : "No, they asked not to be contacted"}</dd>
      </dl>

      <section aria-labelledby="fb-status">
        <p id="fb-status" className="adm-label">
          Where it stands
        </p>
        <div className="adm-feedback-set" role="group" aria-labelledby="fb-status">
          {SET_TO.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              <b>{STATUS[s].label}</b>
              <small>{STATUS[s].hint}</small>
            </button>
          ))}
        </div>
      </section>

      <ReplyBox key={f.id} f={f} reply={reply} />
    </Drawer>
  );
}

/** The team's reply: a box when they said we may write back, the sent message once it's gone. */
function ReplyBox({ f, reply }: { f: AdminFeedback; reply?: string }) {
  const [draft, setDraft] = useState("");
  const name = firstName(f.username);
  const templates: [string, string][] = [
    ["Thanks", `Hi ${name}, thank you for this! We read every message.`],
    ["It's planned", `Hi ${name}, great idea. It's on our list now, and we'll let you know when it's out.`],
    ["It's fixed", `Hi ${name}, thanks for telling us. This is fixed now. Could you try again and let us know?`],
    ["Tell us more", `Hi ${name}, thanks! Could you tell us a bit more, like what phone you use and what you tapped?`],
  ];

  if (reply)
    return (
      <section aria-label="Your reply" className="adm-feedback-thread">
        <p className="adm-label">Your reply</p>
        <p className="adm-feedback-bubble">{reply}</p>
        <small className="adm-feedback-bubble-meta">
          <ReplyIcon /> Sent as the Pinnly team to @{f.username}
        </small>
      </section>
    );

  if (!f.reply)
    return (
      <section aria-label="Reply" className="adm-feedback-noreply">
        <p className="font-semibold">No reply for this one</p>
        <p className="text-sm text-ink-soft">They asked not to be contacted about it. You can still mark it planned or fixed to keep track.</p>
      </section>
    );

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    act((s) => ({ ...s, feedback: { ...s.feedback, [f.id]: { ...s.feedback[f.id], reply: text } } }), {
      action: "Replied to feedback",
      target: `@${f.username}`,
      detail: clip(text, 120),
      area: "feedback",
    });
    toast("Reply sent");
  };

  return (
    <form
      className="adm-field"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={`fb-reply-${f.id}`} className="adm-label">
        Reply to @{f.username}
      </label>
      <div className="adm-chips is-small" role="group" aria-label="Start from">
        {templates.map(([label, text]) => (
          <button key={label} type="button" className="adm-chip" aria-pressed={draft === text} onClick={() => setDraft(text)}>
            {label}
          </button>
        ))}
      </div>
      <textarea
        id={`fb-reply-${f.id}`}
        className="adm-input"
        rows={4}
        maxLength={1000}
        value={draft}
        placeholder="Write a short, friendly reply."
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="flex items-center justify-between gap-3">
        <small className="text-xs text-ink-soft">{draft.length} / 1000 · They see it as from the Pinnly team.</small>
        <button type="submit" className="adm-btn is-ember is-small" disabled={!draft.trim()}>
          Send reply
        </button>
      </div>
    </form>
  );
}

function ReplyIcon() {
  return (
    <svg className="adm-feedback-icon" viewBox="0 0 24 24" aria-hidden>
      <path d="M9 7 4 12l5 5" />
      <path d="M4 12h10a6 6 0 0 1 6 6v1" />
    </svg>
  );
}
