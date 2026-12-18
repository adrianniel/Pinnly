"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { MouseEvent } from "react";
import { PAYMENTS, REWARDS_GIVEN, USERS, agoHours, peso, userBy, type Payment, type PaymentStatus, type Product } from "./data";
import { act, logOnly, useAdminState } from "./store";
import { Badge, Bars, Card, Chips, Confirm, Drawer, Empty, PageHead, Person, SearchBox, Spark, Stat, toast, type Tone } from "./ui";
import "./income.css";

/*
 * Income: money in from Wall+ extensions and Reveals. One range at the top
 * scopes everything below it (stats, charts, top spenders, transactions).
 * Refunds the team makes are kept in the admin store and counted right away.
 */

type Range = "7" | "30" | "90" | "all";
type StatusFilter = "all" | PaymentStatus;

const RANGES: { value: Range; label: string; days: number }[] = [
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "all", label: "All", days: Infinity },
];

const DAY = 86_400_000;
const PAGE = 20;

const PRODUCT_NAME: Record<Product, string> = { extension: "Wall+ extension", reveal: "Reveal" };
const STATUS_TONE: Record<PaymentStatus, Tone> = { paid: "ok", refunded: "warn", failed: "bad" };
const METHODS: Payment["method"][] = ["GCash", "Maya", "Card"];

/* Category colours for the split bars, in fixed order (checked for colour-blind separation). */
const SLOTS = ["adm-income-c1", "adm-income-c2", "adm-income-c3"];

const REFUND_REASONS = ["Charged twice", "Didn't get what they paid for", "Goodwill"];

/** A payment as it stands now: the team's refunds on top, and which day it falls on. */
type Tx = Payment & { state: PaymentStatus; day: number };

/* ------------------------------------------------------------ Time */

/*
 * "Now" is read only in the browser: the server render stays the same each
 * time (and Next can prerender it), then dates fill in after hydration.
 */
let clientNow: number | null = null;
/** Each minute, "now" moves on: a tab left open past midnight starts a new day. */
const subscribeNow = (fn: () => void) => {
  const t = window.setInterval(() => {
    clientNow = Date.now();
    fn();
  }, 60_000);
  return () => window.clearInterval(t);
};
const readNow = () => (clientNow ??= Date.now());
const useNow = () => useSyncExternalStore(subscribeNow, readNow, () => null);

/** Which day a payment falls on: 0 is today. Calendar days once "now" is known. */
function dayIndex(daysAgo: number, now: number | null) {
  if (now === null) return Math.floor(daysAgo);
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const at = now - daysAgo * DAY;
  return at >= midnight.getTime() ? 0 : Math.floor((midnight.getTime() - at) / DAY) + 1;
}

const shortDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const longDate = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/* ------------------------------------------------------------ Sums */

type Sums = {
  /** Paid minus refunded. */
  net: number;
  refunds: number;
  refunded: number;
  failed: number;
  payers: Set<string>;
  extensions: number;
  reveals: number;
  extensionAmount: number;
  revealAmount: number;
};

function sum(list: Tx[]): Sums {
  const s: Sums = { net: 0, refunds: 0, refunded: 0, failed: 0, payers: new Set(), extensions: 0, reveals: 0, extensionAmount: 0, revealAmount: 0 };
  for (const t of list) {
    if (t.state === "failed") s.failed++;
    if (t.state === "refunded") {
      s.refunds++;
      s.refunded += t.amount;
    }
    if (t.state !== "paid") continue;
    s.net += t.amount;
    s.payers.add(t.username);
    if (t.product === "extension") {
      s.extensions++;
      s.extensionAmount += t.amount;
    } else {
      s.reveals++;
      s.revealAmount += t.amount;
    }
  }
  return s;
}

/** Change against the period before, in whole percent (none if there was nothing before). */
const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : undefined);

/** Revenue per day (short ranges) or per week (long ones), oldest first. */
function revenueSeries(list: Tx[], days: number, now: number | null) {
  const weekly = days > 30;
  const span = Number.isFinite(days) ? days : Math.max(0, ...list.map((t) => t.day)) + 1;
  const size = weekly ? 7 : 1;
  const sums: number[] = Array.from({ length: Math.ceil(span / size) }, () => 0);
  for (const t of list) {
    const b = Math.floor(t.day / size);
    if (t.state === "paid" && b < sums.length) sums[b] += t.amount;
  }
  const label = (b: number) => {
    if (weekly) return b === 0 ? "This week" : now === null ? `${b}w ago` : shortDate(now - (b * 7 + 6) * DAY);
    if (b === 0) return "Today";
    if (now === null) return `${b}d ago`;
    return days <= 7 ? new Date(now - b * DAY).toLocaleDateString("en-US", { weekday: "short" }) : shortDate(now - b * DAY);
  };
  return { weekly, data: sums.map((value, b) => ({ value, label: label(b) })).reverse() };
}

/* ------------------------------------------------------------ CSV */

const csvCell = (v: string | number) => {
  // Text that starts like a formula is kept as text, so a spreadsheet won't run it.
  const s = typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function downloadCsv(name: string, rows: (string | number)[][]) {
  // The BOM lets Excel read names with accents (ñ, é) correctly.
  const text = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------------------ Page */

export function Income() {
  const s = useAdminState();
  const now = useNow();
  const [range, setRange] = useState<Range>("30");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refundId, setRefundId] = useState<string | null>(null);

  const days = RANGES.find((r) => r.value === range)?.days ?? Infinity;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? "All";

  // Every payment with the team's refunds applied.
  const all = useMemo<Tx[]>(() => {
    const refunded = new Set(s.refunds);
    return PAYMENTS.map((p) => ({ ...p, state: refunded.has(p.id) ? "refunded" : p.status, day: dayIndex(p.at, now) }));
  }, [s.refunds, now]);

  const inRange = useMemo(() => all.filter((t) => t.day < days), [all, days]);
  const cur = useMemo(() => sum(inRange), [inRange]);
  const prev = useMemo(() => (Number.isFinite(days) ? sum(all.filter((t) => t.day >= days && t.day < days * 2)) : null), [all, days]);
  const series = useMemo(() => revenueSeries(inRange, days, now), [inRange, days, now]);

  const compare = range === "all" ? "since the first sale" : `vs the ${days} days before`;
  const best = series.data.reduce((b, d) => (d.value > b.value ? d : b), { label: "", value: 0 });

  // Top spenders in this range.
  const top = useMemo(() => {
    const by = new Map<string, { total: number; extensions: number; reveals: number }>();
    for (const t of inRange) {
      if (t.state !== "paid") continue;
      const e = by.get(t.username) ?? { total: 0, extensions: 0, reveals: 0 };
      e.total += t.amount;
      if (t.product === "extension") e.extensions++;
      else e.reveals++;
      by.set(t.username, e);
    }
    return [...by.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  }, [inRange]);

  // By payment method, with failed payments (a provider having a bad day shows up here).
  const methods = METHODS.map((m, i) => {
    const list = inRange.filter((t) => t.method === m);
    const paid = list.filter((t) => t.state === "paid");
    const failed = list.filter((t) => t.state === "failed").length;
    return {
      label: m,
      value: paid.reduce((n, t) => n + t.amount, 0),
      note: `${paid.length} paid${failed ? ` · ${failed} failed` : ""}`,
      slot: SLOTS[i],
    };
  });

  // Transactions: search, then status.
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    if (!q) return inRange;
    return inRange.filter((t) => {
      const u = userBy(t.username);
      return t.username.toLowerCase().includes(q) || t.ref.toLowerCase().includes(q) || t.id.includes(q) || (u?.name.toLowerCase().includes(q) ?? false);
    });
  }, [inRange, query]);
  const visible = status === "all" ? searched : searched.filter((t) => t.state === status);
  const count = (st: PaymentStatus) => searched.filter((t) => t.state === st).length;

  const open = openId ? all.find((t) => t.id === openId) : undefined;
  // Stable, so the drawer doesn't grab focus again on every render.
  const closeDrawer = useCallback(() => setOpenId(null), []);
  const refunding = refundId ? all.find((t) => t.id === refundId) : undefined;

  const freeExt = REWARDS_GIVEN.extensions * s.settings.prices.extension;
  const freeRev = REWARDS_GIVEN.reveals * s.settings.prices.reveal;

  const whenOf = (t: Tx) => (now === null ? agoHours(t.at * 24) : longDate(now - t.at * DAY));

  function refund(t: Tx, reason: string) {
    act((st) => ({ ...st, refunds: st.refunds.includes(t.id) ? st.refunds : [...st.refunds, t.id] }), {
      action: "Refunded payment",
      target: `@${t.username} · ${t.ref}`,
      detail: `${peso(t.amount)} ${PRODUCT_NAME[t.product]} via ${t.method}. Reason: ${reason}`,
      area: "income",
    });
    toast(`Refunded ${peso(t.amount)} to @${t.username}`);
  }

  function exportCsv() {
    // Same "now" as the table, so the dates in the file match the screen.
    const stamp = now ?? Date.now();
    const rows: (string | number)[][] = [
      ["date", "username", "name", "product", "method", "amount_php", "status", "ref", "payment_id"],
      ...visible.map((t) => [new Date(stamp - t.at * DAY).toISOString(), t.username, userBy(t.username)?.name ?? "", PRODUCT_NAME[t.product], t.method, t.amount, t.state, t.ref, t.id]),
    ];
    const d = new Date(stamp);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    downloadCsv(`pinnly-transactions-${range === "all" ? "all" : `${range}d`}-${date}.csv`, rows);
    logOnly({
      action: "Exported transactions",
      target: "income",
      detail: `${visible.length} rows · ${rangeLabel} · ${status === "all" ? "all statuses" : status}${query.trim() ? ` · search "${query.trim()}"` : ""}`,
      area: "income",
    });
    toast(`Exported ${visible.length} transactions`);
  }

  // A row opens its details, unless the click was on a link or button inside it.
  const rowClick = (t: Tx) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    setOpenId(t.id);
  };

  const changeRange = (r: Range) => {
    setRange(r);
    setShown(PAGE);
  };

  return (
    <>
      <PageHead kicker="Money" title="Income" sub="Money in from Wall+ extensions and Reveals. Amounts are before payment provider fees." />

      {/* One range for everything below. */}
      <div className="adm-toolbar adm-income-range">
        <Chips label="Time range" value={range} onChange={changeRange} options={RANGES.map(({ value, label }) => ({ value, label }))} />
        {now !== null && range !== "all" && (
          <p className="adm-income-span">
            {shortDate(now - (days - 1) * DAY)} – today
          </p>
        )}
      </div>

      <div className="adm-grid is-stats adm-income-stats">
        <Stat
          label="Revenue"
          tone="ember"
          value={peso(cur.net)}
          delta={prev ? change(cur.net, prev.net) : undefined}
          hint={
            <>
              {prev && prev.net === 0 ? "no sales the period before" : compare}
              {series.data.length > 1 && <Spark values={series.data.map((d) => d.value)} />}
            </>
          }
        />
        <Stat
          label="Paying users"
          value={cur.payers.size}
          delta={prev ? change(cur.payers.size, prev.payers.size) : undefined}
          hint={`${Math.round((cur.payers.size / USERS.length) * 100)}% of everyone`}
        />
        <Stat label="Avg per paying user" value={peso(cur.payers.size ? Math.round(cur.net / cur.payers.size) : 0)} hint="paid, after refunds" />
        <Stat label="Extensions sold" value={cur.extensions} hint={peso(cur.extensionAmount)} />
        <Stat label="Reveals sold" value={cur.reveals} hint={peso(cur.revealAmount)} />
        <Stat label="Refunds" tone={cur.refunds ? "bad" : undefined} value={cur.refunds} hint={`${peso(cur.refunded)} back${cur.failed ? ` · ${cur.failed} failed` : ""}`} />
      </div>

      <Card
        title={series.weekly ? "Revenue per week" : "Revenue per day"}
        aside={
          best.value > 0 ? (
            <p className="adm-income-aside">
              Best {series.weekly ? "week" : "day"}: <b>{best.label}</b> · {peso(best.value)}
            </p>
          ) : undefined
        }
      >
        {cur.net > 0 ? (
          <Bars data={series.data} format={peso} every={Math.max(1, Math.ceil(series.data.length / 7))} height={170} />
        ) : (
          <Empty title="No sales in this range">Try a longer range.</Empty>
        )}
      </Card>

      <div className="adm-grid is-2">
        <Card title="By product">
          <Parts
            parts={[
              { label: "Wall+ extensions", value: cur.extensionAmount, note: `${cur.extensions} sold`, slot: SLOTS[0] },
              { label: "Reveals", value: cur.revealAmount, note: `${cur.reveals} sold`, slot: SLOTS[1] },
            ]}
          />
        </Card>
        <Card title="By payment method">
          <Parts parts={methods} />
        </Card>
      </div>

      <div className="adm-grid is-2">
        <Card title="Top spenders" aside={<Badge>{rangeLabel}</Badge>}>
          {top.length ? (
            <ol className="adm-income-top">
              {top.map(([username, e], i) => (
                <li key={username}>
                  <span className="adm-income-rank" aria-hidden>
                    {i + 1}
                  </span>
                  <Person
                    username={username}
                    sub={[e.extensions && `${e.extensions} extension${e.extensions > 1 ? "s" : ""}`, e.reveals && `${e.reveals} Reveal${e.reveals > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
                  />
                  <b className="adm-income-total">{peso(e.total)}</b>
                </li>
              ))}
            </ol>
          ) : (
            <Empty title="Nobody paid in this range" />
          )}
        </Card>

        <Card title="Given free" aside={<Badge>All time</Badge>}>
          <p className="text-sm text-ink-soft">
            Rewards for reaching {s.settings.rewards.extensionAt} and {s.settings.rewards.revealAt} friends. Not income: this is what they&apos;d cost at today&apos;s prices.
          </p>
          <dl className="adm-dl adm-income-free">
            <dt>
              {REWARDS_GIVEN.extensions} Wall+ extension{REWARDS_GIVEN.extensions === 1 ? "" : "s"}
            </dt>
            <dd>{peso(freeExt)}</dd>
            <dt>
              {REWARDS_GIVEN.reveals} Reveal{REWARDS_GIVEN.reveals === 1 ? "" : "s"}
            </dt>
            <dd>{peso(freeRev)}</dd>
            <dt className="adm-income-free-total">Not charged</dt>
            <dd className="adm-income-free-total">{peso(freeExt + freeRev)}</dd>
          </dl>
        </Card>
      </div>

      <Card
        title="Transactions"
        aside={
          <button type="button" className="adm-btn is-quiet is-small" onClick={exportCsv} disabled={!visible.length}>
            <svg className="adm-income-icon" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" />
            </svg>
            Export CSV
          </button>
        }
      >
        <div className="adm-toolbar">
          <SearchBox
            value={query}
            onChange={(v) => {
              setQuery(v);
              setShown(PAGE);
            }}
            placeholder="Search user or ref"
          />
          <Chips
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setShown(PAGE);
            }}
            options={[
              { value: "all", label: "All", count: searched.length },
              { value: "paid", label: "Paid", count: count("paid") },
              { value: "refunded", label: "Refunded", count: count("refunded") },
              { value: "failed", label: "Failed", count: count("failed") },
            ]}
          />
        </div>

        {visible.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table adm-income-tx">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">User</th>
                  <th scope="col">Product</th>
                  <th scope="col">Method</th>
                  <th scope="col" className="is-num">
                    Amount
                  </th>
                  <th scope="col">Ref</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, shown).map((t) => (
                  <tr key={t.id} className="is-link" onClick={rowClick(t)}>
                    <td className="adm-income-when">
                      <span className="whitespace-nowrap">{whenOf(t)}</span>
                    </td>
                    <td className="adm-income-who">
                      <Person username={t.username} size={26} />
                    </td>
                    <td className="adm-income-what">
                      {PRODUCT_NAME[t.product]}
                      <span className="adm-income-phone"> · {t.method}</span>
                    </td>
                    <td className="adm-income-method">{t.method}</td>
                    <td className={`is-num adm-income-amt ${t.state === "paid" ? "" : "is-void"}`}>{peso(t.amount)}</td>
                    <td className="adm-income-refcell">
                      <button type="button" className="adm-income-ref" onClick={() => setOpenId(t.id)} aria-label={`Details for payment ${t.ref}`}>
                        {t.ref}
                      </button>
                    </td>
                    <td className="adm-income-status">
                      <Badge tone={STATUS_TONE[t.state]}>{t.state}</Badge>
                    </td>
                    <td className="adm-income-act">
                      {t.state === "paid" && (
                        <button type="button" className="adm-btn is-quiet is-small" onClick={() => setRefundId(t.id)}>
                          Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length > shown && (
              <div className="adm-income-more">
                <button type="button" className="adm-btn is-quiet" onClick={() => setShown((n) => n + PAGE)}>
                  Show more ({visible.length - shown} left)
                </button>
              </div>
            )}
          </div>
        ) : (
          <Empty title="No transactions match">Try another search, status or range.</Empty>
        )}
      </Card>

      {open && (
        <Drawer
          kicker={`Payment ${open.id}`}
          title={`${peso(open.amount)} · ${PRODUCT_NAME[open.product]}`}
          onClose={closeDrawer}
          footer={
            <>
              {open.state === "paid" && (
                <button
                  type="button"
                  className="adm-btn is-bad"
                  onClick={() => {
                    // Swap the drawer for the confirm step, so Escape only closes one.
                    setOpenId(null);
                    setRefundId(open.id);
                  }}
                >
                  Refund {peso(open.amount)}
                </button>
              )}
              <button
                type="button"
                className="adm-btn is-quiet"
                onClick={() => {
                  if (!navigator.clipboard) return toast("Couldn't copy the ref");
                  navigator.clipboard.writeText(open.ref).then(
                    () => toast("Ref copied"),
                    () => toast("Couldn't copy the ref"),
                  );
                }}
              >
                Copy ref
              </button>
              <button type="button" className="adm-btn is-quiet ml-auto" onClick={closeDrawer}>
                Close
              </button>
            </>
          }
        >
          <PaymentDetails t={open} when={whenOf(open)} all={all} />
        </Drawer>
      )}

      {refunding && (
        <Confirm
          tone="bad"
          title={`Refund ${peso(refunding.amount)} to ${userBy(refunding.username)?.name ?? `@${refunding.username}`}?`}
          body={
            <>
              For a {PRODUCT_NAME[refunding.product]}, paid with {refunding.method} (ref <span className="font-mono">{refunding.ref}</span>). The money goes back to them and this
              can&apos;t be undone.
            </>
          }
          confirm="Refund"
          reason="Why are you refunding?"
          reasons={REFUND_REASONS}
          onConfirm={(why) => refund(refunding, why)}
          onClose={() => setRefundId(null)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ Parts */

/**
 * Parts of the money, as one bar split in segments, then a small table:
 * name, how many, amount and share. The table carries every value, so
 * colour is never the only way to tell them apart.
 */
function Parts({ parts }: { parts: { label: string; value: number; note: string; slot: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const share = (v: number) => (total ? Math.round((v / total) * 100) : 0);
  return (
    <div>
      <div className="adm-split" role="img" aria-label={parts.map((p) => `${p.label} ${peso(p.value)}, ${share(p.value)}%`).join("; ")}>
        {total > 0 && parts.map((p) => p.value > 0 && <span key={p.label} className={p.slot} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label}: ${peso(p.value)}`} />)}
      </div>
      <ul className="adm-income-parts">
        {parts.map((p) => (
          <li key={p.label}>
            <i className={p.slot} aria-hidden />
            <span className="adm-income-parts-name">
              {p.label}
              <small>{p.note}</small>
            </span>
            <b>{peso(p.value)}</b>
            <span className="adm-income-parts-share">{share(p.value)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------ Details */

function PaymentDetails({ t, when, all }: { t: Tx; when: string; all: Tx[] }) {
  const theirs = all.filter((x) => x.username === t.username);
  const paid = theirs.filter((x) => x.state === "paid");
  // The 8 most recent, always including the one that's open.
  const recent = theirs.slice(0, 8);
  const list = recent.some((x) => x.id === t.id) ? recent : [...recent.slice(0, 7), t];
  return (
    <>
      <Person username={t.username} size={40} />
      <dl className="adm-dl">
        <dt>Status</dt>
        <dd>
          <Badge tone={STATUS_TONE[t.state]}>{t.state}</Badge>
        </dd>
        <dt>Amount</dt>
        <dd>{peso(t.amount)}</dd>
        <dt>Product</dt>
        <dd>{PRODUCT_NAME[t.product]}</dd>
        <dt>Paid with</dt>
        <dd>{t.method}</dd>
        <dt>When</dt>
        <dd>{when}</dd>
        <dt>Provider ref</dt>
        <dd className="font-mono">{t.ref}</dd>
        <dt>Payment id</dt>
        <dd className="font-mono">{t.id}</dd>
      </dl>
      {t.state === "failed" && <p className="text-sm text-ink-soft">This payment didn&apos;t go through, so nothing was charged and nothing was given.</p>}
      {t.state === "refunded" && <p className="text-sm text-ink-soft">The money went back to them. It doesn&apos;t count in revenue.</p>}

      <section>
        <p className="adm-label">All their payments</p>
        <p className="mt-1 text-sm">
          {paid.length} paid, {peso(paid.reduce((n, x) => n + x.amount, 0))} in all
          {theirs.length > paid.length ? ` · ${theirs.length - paid.length} refunded or failed` : ""}
        </p>
        <ul className="adm-income-history">
          {list.map((x) => (
            <li key={x.id} className={x.id === t.id ? "is-this" : ""}>
              <span>{PRODUCT_NAME[x.product]}</span>
              <span className="adm-income-history-when">{agoHours(x.at * 24)}</span>
              <b className={x.state === "paid" ? "" : "is-void"}>{peso(x.amount)}</b>
            </li>
          ))}
        </ul>
        {theirs.length > list.length && <p className="mt-2 text-xs text-ink-soft">and {theirs.length - list.length} older</p>}
      </section>
    </>
  );
}
