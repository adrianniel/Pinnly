"use client";

import { useId, useState } from "react";
import type { ReactNode } from "react";
import { loadSite } from "../site";
import { agoMs, peso } from "./data";
import { send, toSheet, useLive, type Sheet } from "./live";
import { ADMIN_IDLE_MS, RESERVED_USERNAMES } from "./session";
import { Badge, Card, Confirm, Loading, PageHead, Toggle, toast } from "./ui";
import "./site.css";

/*
 * Site settings: how Pinnly runs. Switches save the moment you flip them;
 * typed values wait for Save. Prices ask first, since they change what
 * people pay. Every change goes in the audit log as "from X to Y".
 */

const GROUPS = [
  { id: "site", label: "Site" },
  { id: "safety", label: "Safety" },
  { id: "prices", label: "Prices" },
  { id: "rewards", label: "Rewards" },
  { id: "names", label: "Reserved names" },
  { id: "security", label: "Admin security" },
] as const;

const onOff = (b: boolean) => (b ? "on" : "off");

/** A whole number from a typed value, or NaN. */
const whole = (s: string) => (/^\s*\d+\s*$/.test(s) ? Number(s) : NaN);
const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

export function SiteSettings() {
  const { data, setData, error, load } = useLive("/settings", toSheet);
  return data ? <Page data={data} setData={setData} /> : <Loading error={error} onRetry={load} />;
}

function Page({ data, setData }: { data: Sheet; setData: (next: Sheet) => void }) {
  const { settings: set, changed, signIns, signedOutAll } = data;
  const [confirm, setConfirm] = useState<null | "maintenance" | "prices" | "signout">(null);

  /** Change one thing now; the API logs what it was and what it is. True if it went through. */
  const save = async (what: string, value: unknown, done: string, why?: string) => {
    const answer = await send<Sheet>("/settings", { what, value, why });
    if (!answer) return false;
    setData(answer);
    toast(done);
    // This tab's own pages go by them too.
    void loadSite();
    return true;
  };

  /* ---- Safety numbers (typed, wait for Save) ---- */
  const [wait, setWait] = useState<string | null>(null);
  const [perHour, setPerHour] = useState<string | null>(null);
  const waitV = wait ?? String(set.newAccountWait);
  const perHourV = perHour ?? String(set.pinsPerHour);
  const waitOk = within(whole(waitV), 0, 168);
  const perHourOk = within(whole(perHourV), 1, 500);
  const safetyDirty = whole(waitV) !== set.newAccountWait || whole(perHourV) !== set.pinsPerHour;

  const saveSafety = async () => {
    if (!(await save("limits", { newAccountWait: whole(waitV), pinsPerHour: whole(perHourV) }, "Safety limits saved"))) return;
    setWait(null);
    setPerHour(null);
  };

  /* ---- Prices (typed, Save asks first) ---- */
  const [ext, setExt] = useState<string | null>(null);
  const [rev, setRev] = useState<string | null>(null);
  const extV = ext ?? String(set.extensionPrice);
  const revV = rev ?? String(set.revealPrice);
  const extOk = within(whole(extV), 20, 9999);
  const revOk = within(whole(revV), 20, 9999);
  const priceChanges = [
    { label: "Wall+ extension", from: set.extensionPrice, to: whole(extV) },
    { label: "Reveal", from: set.revealPrice, to: whole(revV) },
  ].filter((c) => c.to !== c.from);
  const pricesDirty = priceChanges.length > 0;

  /* ---- Rewards (typed, wait for Save) ---- */
  const [extAt, setExtAt] = useState<string | null>(null);
  const [revAt, setRevAt] = useState<string | null>(null);
  const extAtV = extAt ?? String(set.extensionReward);
  const revAtV = revAt ?? String(set.revealReward);
  const extAtOk = within(whole(extAtV), 1, 500);
  const revAtOk = within(whole(revAtV), 1, 500);
  const rewardsDirty = whole(extAtV) !== set.extensionReward || whole(revAtV) !== set.revealReward;

  const saveRewards = async () => {
    if (!(await save("rewards", { extensionReward: whole(extAtV), revealReward: whole(revAtV) }, "Rewards saved"))) return;
    setExtAt(null);
    setRevAt(null);
  };

  return (
    <>
      <PageHead
        kicker="Site"
        title="Site settings"
        sub="How Pinnly runs for everyone. Switches save right away; typed values wait for Save."
        actions={
          <div className="adm-site-status" aria-label="Site status">
            <Badge tone={set.maintenance ? "warn" : "ok"}>{set.maintenance ? "Maintenance" : "Site is up"}</Badge>
            <Badge tone={set.signups ? "ok" : "muted"}>Sign-ups {onOff(set.signups)}</Badge>
            <Badge tone={set.anonymous ? "ok" : "muted"}>Anonymous {onOff(set.anonymous)}</Badge>
          </div>
        }
      />

      <div className="adm-site-settings">
        <nav className="adm-site-jump" aria-label="Settings groups">
          {GROUPS.map((g) => (
            <a key={g.id} href={`#set-${g.id}`}>
              {g.label}
            </a>
          ))}
        </nav>

        <div className="adm-site-cards">
          {/* ---------------------------------------------------- Site */}
          <Group id="site">
            <Card title="Site" aside={<Changed entry={changed.site} />}>
              <Toggle
                checked={set.maintenance}
                onChange={(on) => {
                  if (on) return setConfirm("maintenance");
                  void save("maintenance", false, "Maintenance mode is off. Pinnly is back");
                }}
                label="Maintenance mode"
                sub={set.maintenance ? "On: everyone else sees a “back soon” page." : "Shows everyone else a “back soon” page. You can still get in."}
              />
              <Toggle
                checked={set.signups}
                onChange={(on) => {
                  void save("signups", on, on ? "New sign-ups are open" : "New sign-ups are closed");
                }}
                label="New sign-ups open"
                sub={set.signups ? "Anyone can make a wall." : "Closed: people who already have a wall can still log in."}
              />
              <Toggle
                checked={set.anonymous}
                onChange={(on) => {
                  void save("anonymous", on, on ? "Anonymous notes are allowed" : "Anonymous notes are off");
                }}
                label="Anonymous notes allowed"
                sub={set.anonymous ? "Visitors may pin without showing their name." : "Off: every new note shows who pinned it."}
              />
            </Card>
          </Group>

          {/* ---------------------------------------------------- Safety */}
          <Group id="safety">
            <Card title="Safety" aside={safetyDirty ? <Badge tone="warn">Unsaved</Badge> : <Changed entry={changed.safety} />}>
              <BlockedWords words={set.blockedWords} save={save} />
              <form
                className="adm-site-numbers"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (safetyDirty && waitOk && perHourOk) void saveSafety();
                }}
              >
                <NumberField
                  label="New account wait"
                  sub="Hours a new account waits before it can pin. Stops throwaway accounts. 0 means no wait."
                  value={waitV}
                  onChange={setWait}
                  min={0}
                  max={168}
                  suffix="hours"
                  error={!waitOk ? "Use a whole number from 0 to 168." : undefined}
                />
                <NumberField
                  label="Most notes per hour"
                  sub="How many notes one account can pin in an hour."
                  value={perHourV}
                  onChange={setPerHour}
                  min={1}
                  max={500}
                  suffix="notes"
                  error={!perHourOk ? "Use a whole number from 1 to 500." : undefined}
                />
                <SaveRow
                  dirty={safetyDirty}
                  ok={waitOk && perHourOk}
                  onUndo={() => {
                    setWait(null);
                    setPerHour(null);
                  }}
                />
              </form>
            </Card>
          </Group>

          {/* ---------------------------------------------------- Prices */}
          <Group id="prices">
            <Card title="Prices" aside={pricesDirty ? <Badge tone="warn">Unsaved</Badge> : <Changed entry={changed.prices} />}>
              <p className="adm-site-help">A new price is for new buys only. What people already bought stays theirs, at what they paid.</p>
              <form
                className="adm-site-numbers"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (pricesDirty && extOk && revOk) setConfirm("prices");
                }}
              >
                <NumberField
                  label="Wall+ extension"
                  sub="One-time, adds a 1,200 px square to a wall."
                  value={extV}
                  onChange={setExt}
                  min={20}
                  max={9999}
                  prefix="₱"
                  error={!extOk ? "Use a whole peso amount from 20 to 9,999." : undefined}
                />
                <NumberField
                  label="Reveal"
                  sub="Per note: shows the owner who pinned an anonymous note."
                  value={revV}
                  onChange={setRev}
                  min={20}
                  max={9999}
                  prefix="₱"
                  error={!revOk ? "Use a whole peso amount from 20 to 9,999." : undefined}
                />
                <SaveRow
                  dirty={pricesDirty}
                  ok={extOk && revOk}
                  label="Save prices"
                  onUndo={() => {
                    setExt(null);
                    setRev(null);
                  }}
                />
              </form>
            </Card>
          </Group>

          {/* ---------------------------------------------------- Rewards */}
          <Group id="rewards">
            <Card title="Rewards" aside={rewardsDirty ? <Badge tone="warn">Unsaved</Badge> : <Changed entry={changed.rewards} />}>
              <p className="adm-site-help">Friends someone needs for a free gift. Rewards already given stay given.</p>
              <form
                className="adm-site-numbers"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (rewardsDirty && extAtOk && revAtOk) void saveRewards();
                }}
              >
                <NumberField
                  label="Free extension at"
                  value={extAtV}
                  onChange={setExtAt}
                  min={1}
                  max={500}
                  suffix="friends"
                  error={!extAtOk ? "Use a whole number from 1 to 500." : undefined}
                />
                <NumberField
                  label="Free Reveal at"
                  value={revAtV}
                  onChange={setRevAt}
                  min={1}
                  max={500}
                  suffix="friends"
                  error={!revAtOk ? "Use a whole number from 1 to 500." : undefined}
                />
                {extAtOk && revAtOk && whole(revAtV) <= whole(extAtV) && (
                  <p className="adm-site-warn" role="status">
                    The free Reveal comes at or before the free extension. That&apos;s allowed, but most set it higher.
                  </p>
                )}
                <SaveRow
                  dirty={rewardsDirty}
                  ok={extAtOk && revAtOk}
                  onUndo={() => {
                    setExtAt(null);
                    setRevAt(null);
                  }}
                />
              </form>
            </Card>
          </Group>

          {/* ---------------------------------------------------- Reserved names */}
          <Group id="names">
            <Card title="Reserved usernames" aside={<Badge>{RESERVED_USERNAMES.length} names</Badge>}>
              <p className="adm-site-help">No one can sign up with these or rename to them, since they&apos;d look like the Pinnly team.</p>
              <ul className="adm-site-words is-read" aria-label="Reserved usernames">
                {RESERVED_USERNAMES.map((n) => (
                  <li key={n} className="adm-site-word">
                    @{n}
                  </li>
                ))}
              </ul>
            </Card>
          </Group>

          {/* ---------------------------------------------------- Security */}
          <Group id="security">
            <Card title="Admin security">
              <dl className="adm-site-rows">
                <div>
                  <dt>
                    Two-step code
                    <small>Asked after your password, every time you sign in.</small>
                  </dt>
                  <dd>
                    <Badge tone="ok">On</Badge>
                  </dd>
                </div>
                <div>
                  <dt>
                    Idle sign-out
                    <small>Admin closes itself when you leave it alone.</small>
                  </dt>
                  <dd>After {Math.round(ADMIN_IDLE_MS / 60000)} min</dd>
                </div>
                <div>
                  <dt>
                    This session
                    <small>{signIns[0] ? `Signed in ${new Date(signIns[0].at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "Signed in on this device"}</small>
                  </dt>
                  <dd>{signIns[0] ? agoMs(signIns[0].at) : "Now"}</dd>
                </div>
              </dl>
              {signIns.length > 1 && (
                <div className="adm-site-signins">
                  <p className="adm-label">Recent sign-ins</p>
                  <ul>
                    {signIns.map((e) => (
                      <li key={e.id}>
                        <span>{new Date(e.at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                        <span>{agoMs(e.at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="adm-site-signout">
                <div>
                  <p className="font-semibold">Sign out of admin on every device</p>
                  <p className="adm-site-help">
                    For a lost phone or a shared computer. This device stays signed in.
                    {signedOutAll && ` Last done ${agoMs(signedOutAll)}.`}
                  </p>
                </div>
                <button type="button" className="adm-btn is-quiet adm-site-danger" onClick={() => setConfirm("signout")}>
                  Sign out everywhere
                </button>
              </div>
            </Card>
          </Group>
        </div>
      </div>

      {confirm === "maintenance" && (
        <Confirm
          title="Turn on maintenance mode?"
          body="Everyone else will see a “back soon” page until you turn it off. Walls, notes and payments wait. You can still use admin and the site."
          confirm="Turn it on"
          tone="bad"
          reason="Why"
          reasons={["Updating the site", "Fixing a problem", "Planned break"]}
          onConfirm={(why) => {
            void save("maintenance", true, "Maintenance mode is on", why);
          }}
          onClose={() => setConfirm(null)}
        />
      )}

      {confirm === "prices" && (
        <Confirm
          title="Change prices?"
          body={
            <>
              <ul className="adm-site-diff">
                {priceChanges.map((c) => (
                  <li key={c.label}>
                    <span>{c.label}</span>
                    <span>
                      <s>{peso(c.from)}</s> → <b>{peso(c.to)}</b> <small>{pct(c.from, c.to)}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <p>New buys pay the new price. Anything already bought stays as it is.</p>
            </>
          }
          confirm="Change prices"
          reason="Why (for the log)"
          reasons={["Promo", "New pricing", "Fixing a typo"]}
          onConfirm={async (why) => {
            if (!(await save("prices", { extensionPrice: whole(extV), revealPrice: whole(revV) }, "Prices changed for new buys", why))) return;
            setExt(null);
            setRev(null);
          }}
          onClose={() => setConfirm(null)}
        />
      )}

      {confirm === "signout" && (
        <Confirm
          title="Sign out everywhere?"
          body="Every other device signed in to admin is signed out and needs the password and code again. This device stays in."
          confirm="Sign out everywhere"
          tone="bad"
          reason="Why"
          reasons={["Lost a device", "Used a shared computer", "Just to be safe"]}
          onConfirm={async (why) => {
            const answer = await send<Sheet>("/settings/signout-others", { why });
            if (!answer) return;
            setData(answer);
            toast("Signed out of admin on every other device");
          }}
          onClose={() => setConfirm(null)}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------ Parts */

const pct = (from: number, to: number) => {
  const p = Math.round(((to - from) / from) * 100);
  return p === 0 ? "" : `${p > 0 ? "+" : ""}${p}%`;
};

/** A card with a place to jump to. */
function Group({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={`set-${id}`} className="adm-site-anchor">
      {children}
    </div>
  );
}

/** "Changed 2h ago", from the audit log. */
function Changed({ entry }: { entry: Sheet["changed"]["site"] }) {
  if (!entry) return null;
  return (
    <span className="adm-site-changed" title={entry.detail ?? undefined}>
      Changed {agoMs(entry.at)}
    </span>
  );
}

function NumberField({
  label,
  sub,
  value,
  onChange,
  min,
  max,
  prefix,
  suffix,
  error,
}: {
  label: string;
  sub?: string;
  value: string;
  onChange: (v: string) => void;
  min: number;
  max: number;
  prefix?: string;
  suffix?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="adm-site-num">
      <div className="adm-site-num-label">
        <label htmlFor={id}>
          <b>{label}</b>
        </label>
        {sub && <small id={`${id}-sub`}>{sub}</small>}
      </div>
      <div className={`adm-site-num-box ${error ? "is-error" : ""}`}>
        {prefix && <span aria-hidden>{prefix}</span>}
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          aria-invalid={!!error}
          aria-describedby={[sub && `${id}-sub`, error && `${id}-err`].filter(Boolean).join(" ") || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span aria-hidden>{suffix}</span>}
      </div>
      {error && (
        <p id={`${id}-err`} className="adm-site-num-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Undo and Save, for a group of typed values. */
function SaveRow({ dirty, ok, onUndo, label = "Save" }: { dirty: boolean; ok: boolean; onUndo: () => void; label?: string }) {
  return (
    <div className="adm-site-actions">
      {dirty && (
        <button type="button" className="adm-btn is-quiet" onClick={onUndo}>
          Undo
        </button>
      )}
      <button type="submit" className="adm-btn is-ember" disabled={!dirty || !ok}>
        {label}
      </button>
    </div>
  );
}

/** Words that hold a note for review: chips to remove, a box to add (commas add several). */
function BlockedWords({ words, save }: { words: string[]; save: (what: string, value: unknown, done: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const id = useId();

  const add = async () => {
    const typed = text
      .split(",")
      .map((w) => w.trim().toLowerCase().replace(/\s+/g, " "))
      .filter(Boolean);
    if (typed.length === 0) return setError("Type a word or phrase first.");
    const short = typed.find((w) => w.length < 2 || w.length > 40);
    if (short) return setError(`“${short}” should be 2 to 40 characters.`);
    const fresh = [...new Set(typed)].filter((w) => !words.includes(w));
    if (fresh.length === 0) return setError(typed.length === 1 ? "That's already on the list." : "Those are already on the list.");
    if (!(await save("addWords", fresh, fresh.length === 1 ? `Added “${fresh[0]}”` : `Added ${fresh.length} words`))) return;
    setText("");
    setError("");
  };

  const remove = (w: string) => void save("removeWord", w, `Removed “${w}”`);

  return (
    <div className="adm-site-block">
      <div className="adm-site-num-label">
        <b id={`${id}-title`}>Blocked words</b>
        <small>Notes with any of these are held for you to check before they show. Capitals don&apos;t matter.</small>
      </div>
      {words.length > 0 ? (
        <ul className="adm-site-words" aria-labelledby={`${id}-title`}>
          {words.map((w) => (
            <li key={w} className="adm-site-word">
              {w}
              <button type="button" aria-label={`Remove ${w}`} onClick={() => remove(w)}>
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M7 7l10 10M17 7 7 17" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="adm-site-help">No blocked words. Every note shows right away.</p>
      )}
      <form
        className="adm-site-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label htmlFor={id} className="sr-only">
          Add a blocked word
        </label>
        <input
          id={id}
          className="adm-input"
          value={text}
          placeholder="Add a word or link, e.g. promo-load"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError("");
          }}
        />
        <button type="submit" className="adm-btn" disabled={!text.trim()}>
          Add
        </button>
      </form>
      {error && (
        <p id={`${id}-err`} className="adm-site-num-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
