"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import type { MouseEvent } from "react";
import { agoMs, peso } from "./data";
import { ask, methodName, send, short, toTill, useLive, type LivePayment, type LivePerson, type PaymentStatus, type Product, type Till } from "./live";
import { Badge, Bars, Card, Chips, Confirm, Drawer, Empty, Loading, PageHead, Person, SearchBox, Spark, Stat, toast, type Tone } from "./ui";
import "./income.css";

/*
 * Income: money in from Wall+ extensions and Reveals. One range at the top
 * scopes everything below it (stats, charts, top spenders, transactions).
 * Refunds are sent by hand; open a payment to write one down. Friends' rewards are free, so they aren't here.
 */

type Range = "7" | "30" | "90" | "all";
type StatusFilter = "all" | "trouble" | PaymentStatus;

const RANGES: { value: Range; label: string; days: number }[] = [
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "all", label: "All", days: Infinity },
];

const DAY = 86_400_000;
const PAGE = 20;

const PRODUCT_NAME: Record<Product, string> = { extension: "Wall+ extension", reveal: "Reveal" };
const STATUS_TONE: Record<PaymentStatus, Tone> = { pending: "info", paid: "ok", refunded: "warn", failed: "bad" };

/* Category colours for the split bars, in fixed order (checked for colour-blind separation). */
const SLOTS = ["adm-income-c1", "adm-income-c2", "adm-income-c3"];

/** A payment, and which day it falls on. */
type Tx = LivePayment & { day: number };
const methodOf = (t: LivePayment) => methodName(t.method) ?? t.provider ?? "Not known";
/** Whose it is: payments of deleted accounts can't be told apart, so each counts alone. */
const payer = (t: LivePayment) => t.from?.username ?? `gone:${t.id}`;

/* ------------------------------------------------------------ Time */

/** Each minute, "now" moves on: a tab left open past midnight starts a new day. */
let clock = Date.now();
const subscribeNow = (fn: () => void) => {
  const t = window.setInterval(() => {
    clock = Date.now();
    fn();
  }, 60_000);
  return () => window.clearInterval(t);
};
const useNow = () =>
  useSyncExternalStore(
    subscribeNow,
    () => clock,
    () => clock,
  );

/** Midnight, that many days before today, by the calendar. */
const dayStart = (now: number, daysAgo: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
};

/** Which day a payment falls on: 0 is today. */
const dayIndex = (at: number, now: number) => {
  const d = new Date(at);
  // Rounded: a day is an hour short or long when the clocks change.
  return Math.max(0, Math.round((dayStart(now, 0) - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / DAY));
};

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
    if (t.status === "failed") s.failed++;
    if (t.status === "refunded") {
      s.refunds++;
      s.refunded += t.amount;
    }
    if (t.status !== "paid") continue;
    s.net += t.amount;
    s.payers.add(payer(t));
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
function revenueSeries(list: Tx[], days: number, now: number) {
  const weekly = days > 30;
  const span = Number.isFinite(days) ? days : Math.max(0, ...list.map((t) => t.day)) + 1;
  const size = weekly ? 7 : 1;
  const sums: number[] = Array.from({ length: Math.ceil(span / size) }, () => 0);
  for (const t of list) {
    const b = Math.floor(t.day / size);
    if (t.status === "paid" && b < sums.length) sums[b] += t.amount;
  }
  const label = (b: number) => {
    if (weekly) return b === 0 ? "This week" : shortDate(dayStart(now, b * 7 + 6));
    if (b === 0) return "Today";
    return days <= 7 ? new Date(dayStart(now, b)).toLocaleDateString("en-US", { weekday: "short" }) : shortDate(dayStart(now, b));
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

/** From the overview: straight to the ones that need a look. It's drawn only once the data is in, so there's an address by then. */
const asked = () => new URLSearchParams(window.location.search).get("filter") === "trouble";

export function Income() {
  const { data, error, load } = useLive("/income", toTill);
  return data ? <Page data={data} load={load} /> : <Loading error={error} onRetry={load} />;
}

function Page({ data, load }: { data: Till; load: () => Promise<void> }) {
  const now = useNow();
  const [range, setRange] = useState<Range>(() => (asked() ? "all" : "30"));
  const [status, setStatus] = useState<StatusFilter>(() => (asked() ? "trouble" : "all"));
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<Tx | null>(null);
  const [keep, setKeep] = useState(false);

  const days = RANGES.find((r) => r.value === range)?.days ?? Infinity;
  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? "All";

  const all = useMemo<Tx[]>(() => data.payments.map((p) => ({ ...p, day: dayIndex(p.at, now) })), [data.payments, now]);

  const inRange = useMemo(() => all.filter((t) => t.day < days), [all, days]);
  const cur = useMemo(() => sum(inRange), [inRange]);
  const prev = useMemo(() => (Number.isFinite(days) ? sum(all.filter((t) => t.day >= days && t.day < days * 2)) : null), [all, days]);
  const series = useMemo(() => revenueSeries(inRange, days, now), [inRange, days, now]);

  const compare = range === "all" ? "since the first sale" : `vs the ${days} days before`;
  const best = series.data.reduce((b, d) => (d.value > b.value ? d : b), { label: "", value: 0 });

  // Top spenders in this range.
  const top = useMemo(() => {
    const by = new Map<string, { from: LivePerson | null; total: number; extensions: number; reveals: number }>();
    for (const t of inRange) {
      if (t.status !== "paid") continue;
      const e = by.get(payer(t)) ?? { from: t.from, total: 0, extensions: 0, reveals: 0 };
      e.total += t.amount;
      if (t.product === "extension") e.extensions++;
      else e.reveals++;
      by.set(payer(t), e);
    }
    return [...by.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 6);
  }, [inRange]);

  // By payment method, with failed payments (a provider having a bad day shows up here).
  const methods = [...new Set(inRange.filter((t) => t.status !== "pending").map(methodOf))].sort().map((m, i) => {
    const list = inRange.filter((t) => t.status !== "pending" && methodOf(t) === m);
    const paid = list.filter((t) => t.status === "paid");
    const failed = list.filter((t) => t.status === "failed").length;
    return {
      label: m,
      value: paid.reduce((n, t) => n + t.amount, 0),
      note: `${paid.length} paid${failed ? ` · ${failed} failed` : ""}`,
      slot: SLOTS[i % SLOTS.length],
    };
  });

  // Transactions: search, then status.
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    if (!q) return inRange;
    return inRange.filter((t) => [t.from?.username, t.from?.name, t.ref, t.id].some((v) => v?.toLowerCase().includes(q)));
  }, [inRange, query]);
  const troubled = searched.filter((t) => t.trouble);
  const visible = status === "all" ? searched : status === "trouble" ? troubled : searched.filter((t) => t.status === status);
  const count = (st: PaymentStatus) => searched.filter((t) => t.status === st).length;

  const open = openId ? all.find((t) => t.id === openId) : undefined;
  // Stable, so the drawer doesn't grab focus again on every render.
  const closeDrawer = useCallback(() => setOpenId(null), []);

  function exportCsv() {
    const rows: (string | number)[][] = [
      ["date", "username", "name", "product", "method", "amount_php", "status", "ref", "payment_id"],
      ...visible.map((t) => [new Date(t.at).toISOString(), t.from?.username ?? "", t.from?.name ?? "Deleted account", PRODUCT_NAME[t.product], methodOf(t), t.amount, t.status, t.ref ?? "", t.id]),
    ];
    const d = new Date(now);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    downloadCsv(`pinnly-transactions-${range === "all" ? "all" : `${range}d`}-${date}.csv`, rows);
    void ask("/exported", {
      what: "income",
      detail: `${visible.length} rows · ${rangeLabel} · ${status === "all" ? "all statuses" : status}${query.trim() ? ` · search "${query.trim()}"` : ""}`,
    });
    toast(`Exported ${visible.length} transactions`);
  }

  // A row opens its details, unless the click was on a link or button inside it.
  const rowClick = (t: Tx) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    setOpenId(t.id);
  };

  async function giveBack(t: Tx, why: string) {
    setRefunding(null);
    if (await send(`/income/${t.id}/refund`, { why, keep })) toast(`${peso(t.amount)} is marked as sent back`);
    await load();
  }

  const changeRange = (r: Range) => {
    setRange(r);
    setShown(PAGE);
  };

  return (
    <>
      <PageHead kicker="Money" title="Income" sub="Money in from Wall+ extensions and Reveals. Amounts are before payment provider fees." />
      {data.total > data.payments.length && <p className="mb-4 text-sm text-ink-soft">These numbers cover the newest {data.payments.length.toLocaleString("en-US")} of {data.total.toLocaleString("en-US")} payments.</p>}

      {/* One range for everything below. */}
      <div className="adm-toolbar adm-income-range">
        <Chips label="Time range" value={range} onChange={changeRange} options={RANGES.map(({ value, label }) => ({ value, label }))} />
        {range !== "all" && (
          <p className="adm-income-span">
            {shortDate(dayStart(now, days - 1))} – today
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
          hint={`${data.people ? Math.round((cur.payers.size / data.people) * 100) : 0}% of everyone`}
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
              {top.map(([key, e], i) => (
                <li key={key}>
                  <span className="adm-income-rank" aria-hidden>
                    {i + 1}
                  </span>
                  <Person
                    person={e.from}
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
              ...(troubled.length || status === "trouble" ? [{ value: "trouble" as const, label: "Needs you", count: troubled.length }] : []),
              { value: "paid", label: "Paid", count: count("paid") },
              { value: "refunded", label: "Refunded", count: count("refunded") },
              { value: "failed", label: "Failed", count: count("failed") },
              { value: "pending", label: "Not finished", count: count("pending") },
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
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, shown).map((t) => (
                  <tr key={t.id} className="is-link" onClick={rowClick(t)}>
                    <td className="adm-income-when">
                      <span className="whitespace-nowrap">{longDate(t.at)}</span>
                    </td>
                    <td className="adm-income-who">
                      <Person person={t.from} size={26} />
                    </td>
                    <td className="adm-income-what">
                      {PRODUCT_NAME[t.product]}
                      <span className="adm-income-phone"> · {methodOf(t)}</span>
                    </td>
                    <td className="adm-income-method">{methodOf(t)}</td>
                    <td className={`is-num adm-income-amt ${t.status === "paid" ? "" : "is-void"}`}>{peso(t.amount)}</td>
                    <td className="adm-income-refcell">
                      <button type="button" className="adm-income-ref" onClick={() => setOpenId(t.id)} aria-label={`Details for payment ${t.ref ?? short(t.id)}`}>
                        {t.ref ?? short(t.id)}
                      </button>
                    </td>
                    <td className="adm-income-status">
                      <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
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
          kicker={`Payment ${short(open.id)}`}
          title={`${peso(open.amount)} · ${PRODUCT_NAME[open.product]}`}
          onClose={closeDrawer}
          footer={
            <>
              <button
                type="button"
                className="adm-btn is-quiet"
                onClick={() => {
                  if (!navigator.clipboard) return toast("Couldn't copy the ref");
                  navigator.clipboard.writeText(open.ref ?? open.id).then(
                    () => toast("Ref copied"),
                    () => toast("Couldn't copy the ref"),
                  );
                }}
              >
                Copy ref
              </button>
              {open.status === "paid" && (
                <button
                  type="button"
                  className="adm-btn is-quiet ml-auto"
                  onClick={() => {
                    setKeep(false);
                    setRefunding(open);
                    closeDrawer();
                  }}
                >
                  Refund
                </button>
              )}
              <button type="button" className={`adm-btn is-quiet ${open.status === "paid" ? "" : "ml-auto"}`} onClick={closeDrawer}>
                Close
              </button>
            </>
          }
        >
          <PaymentDetails t={open} when={longDate(open.at)} all={all} />
        </Drawer>
      )}

      {refunding && (
        <Confirm
          title={`Sent back ${peso(refunding.amount)}?`}
          body={
            <>
              <p>
                Send it to {refunding.from ? `@${refunding.from.username}` : "whoever paid"} yourself first: SikatPay doesn&apos;t give money back. Their email is on their page in Users, to ask where to
                send it. This only writes it down, tells them, and can&apos;t be undone.
              </p>
              {refunding.given && (
                <label className="mt-3 flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
                  <span>Let them keep the {refunding.product === "extension" ? "extension" : "Reveal"}</span>
                </label>
              )}
            </>
          }
          confirm="I sent it back"
          tone="bad"
          reason="Why"
          reasons={["They asked for it", "Paid twice", "Didn't get what they paid for"]}
          onConfirm={(why) => void giveBack(refunding, why)}
          onClose={() => setRefunding(null)}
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
  const theirs = all.filter((x) => payer(x) === payer(t));
  const paid = theirs.filter((x) => x.status === "paid");
  // The 8 most recent, always including the one that's open.
  const recent = theirs.slice(0, 8);
  const list = recent.some((x) => x.id === t.id) ? recent : [...recent.slice(0, 7), t];
  return (
    <>
      <Person person={t.from} size={40} />
      <dl className="adm-dl">
        <dt>Status</dt>
        <dd>
          <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
        </dd>
        <dt>Amount</dt>
        <dd>{peso(t.amount)}</dd>
        <dt>Product</dt>
        <dd>
          {PRODUCT_NAME[t.product]}
          {t.side ? `, ${t.side}` : ""}
          {t.status === "refunded" && t.given ? " (they kept it)" : ""}
        </dd>
        <dt>Paid with</dt>
        <dd>{methodOf(t)}</dd>
        <dt>Through</dt>
        <dd>{t.provider ?? "Not known"}</dd>
        <dt>When</dt>
        <dd>{when}</dd>
        <dt>Provider ref</dt>
        <dd className="font-mono">{t.ref ?? "None"}</dd>
        <dt>Payment id</dt>
        <dd className="font-mono">{t.id}</dd>
      </dl>
      {t.status === "failed" && <p className="text-sm text-ink-soft">This payment didn&apos;t go through, so nothing was charged and nothing was given.</p>}
      {t.status === "pending" && <p className="text-sm text-ink-soft">They started this payment but it hasn&apos;t gone through. It doesn&apos;t count in revenue.</p>}
      {t.trouble && <p className="text-sm font-semibold">{t.trouble}</p>}
      {t.status === "refunded" && !t.trouble && <p className="text-sm text-ink-soft">The money went back to them. It doesn&apos;t count in revenue.</p>}

      <section>
        <p className="adm-label">All their payments</p>
        <p className="mt-1 text-sm">
          {paid.length} paid, {peso(paid.reduce((n, x) => n + x.amount, 0))} in all
          {theirs.length > paid.length ? ` · ${theirs.length - paid.length} not paid or given back` : ""}
        </p>
        <ul className="adm-income-history">
          {list.map((x) => (
            <li key={x.id} className={x.id === t.id ? "is-this" : ""}>
              <span>{PRODUCT_NAME[x.product]}</span>
              <span className="adm-income-history-when">{agoMs(x.at)}</span>
              <b className={x.status === "paid" ? "" : "is-void"}>{peso(x.amount)}</b>
            </li>
          ))}
        </ul>
        {theirs.length > list.length && <p className="mt-2 text-xs text-ink-soft">and {theirs.length - list.length} older</p>}
      </section>
    </>
  );
}
