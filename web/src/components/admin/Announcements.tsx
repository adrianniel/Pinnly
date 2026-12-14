"use client";

import { useId, useRef, useState } from "react";
import { Logo } from "../Logo";
import { agoMs, type AdminUser, type Announcement } from "./data";
import { act, useAdminState } from "./store";
import { Badge, Card, Chips, Confirm, Empty, PageHead, Toggle, toast, useUsers, type Tone } from "./ui";
import "./site.css";

/*
 * Announcements: short messages from the team, taped across the top of
 * walls. Write one, pick who sees it, and post it live or keep it off for
 * later. Walls show the newest live one meant for them. The preview shows
 * the draft as it will look, or what walls see right now.
 */

type Audience = Announcement["audience"];
type Wall = "free" | "wall-plus";

const AUDIENCE: Record<Audience, { label: string; tone: Tone }> = {
  everyone: { label: "Everyone", tone: "info" },
  free: { label: "Free walls", tone: "muted" },
  "wall-plus": { label: "Wall+ walls", tone: "ember" },
};

/** Which kinds of wall an audience reaches. */
const WALLS: Record<Audience, Wall[]> = { everyone: ["free", "wall-plus"], free: ["free"], "wall-plus": ["wall-plus"] };

/** How many walls each audience reaches: open, not banned (sample users for now). */
function reachOf(users: AdminUser[]): Record<Audience, number> {
  const open = users.filter((u) => !u.closed && u.status !== "banned");
  return {
    everyone: open.length,
    free: open.filter((u) => u.extensions === 0).length,
    "wall-plus": open.filter((u) => u.extensions > 0).length,
  };
}

const TITLE_MAX = 60;
const BODY_MAX = 200;

type Draft = { title: string; body: string; audience: Audience; active: boolean };
const BLANK: Draft = { title: "", body: "", audience: "everyone", active: true };

const shortDate = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const quote = (t: string) => `"${t.length > 40 ? `${t.slice(0, 39)}…` : t}"`;

/** For a live announcement: the walls a newer live one already covers. */
function coveredBy(list: Announcement[], a: Announcement): Wall[] {
  const newer = list.filter((b) => b.active && b.id !== a.id && b.at > a.at).flatMap((b) => WALLS[b.audience]);
  return WALLS[a.audience].filter((w) => newer.includes(w));
}

export function Announcements() {
  const state = useAdminState();
  const REACH = reachOf(useUsers());
  const list = [...state.announcements].sort((a, b) => b.at - a.at);
  const live = list.filter((a) => a.active);

  const [draft, setDraft] = useState<Draft>(BLANK);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "live" | "off">("all");
  const [viewer, setViewer] = useState<Wall>("free");
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const fid = useId();

  const editingItem = editing ? list.find((a) => a.id === editing) : undefined;
  const title = draft.title.trim();
  const body = draft.body.trim();
  const changed = editingItem
    ? editingItem.title !== title || editingItem.body !== body || editingItem.audience !== draft.audience || editingItem.active !== draft.active
    : true;
  const canSave = title.length > 0 && body.length > 0 && changed;
  const composing = title.length > 0 || body.length > 0;

  const reset = () => {
    setDraft(BLANK);
    setEditing(null);
  };

  const startEdit = (a: Announcement) => {
    setEditing(a.id);
    setDraft({ title: a.title, body: a.body, audience: a.audience, active: a.active });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    formRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    titleRef.current?.focus({ preventScroll: true });
  };

  const save = () => {
    if (!canSave) return;
    if (editingItem) {
      const what = [
        editingItem.title !== title && "title",
        editingItem.body !== body && "message",
        editingItem.audience !== draft.audience && `audience from ${AUDIENCE[editingItem.audience].label} to ${AUDIENCE[draft.audience].label}`,
        editingItem.active !== draft.active && (draft.active ? "turned on" : "turned off"),
      ].filter(Boolean);
      act((s) => ({ ...s, announcements: s.announcements.map((a) => (a.id === editingItem.id ? { ...a, title, body, audience: draft.audience, active: draft.active } : a)) }), {
        action: "Edited announcement",
        target: quote(title),
        detail: `Changed ${what.join(", ")}`,
        area: "site",
      });
      toast("Announcement saved");
    } else {
      const now = Date.now();
      const item: Announcement = { id: `a${now.toString(36)}`, title, body, audience: draft.audience, at: now, active: draft.active };
      act((s) => ({ ...s, announcements: [item, ...s.announcements] }), {
        action: draft.active ? "Posted announcement" : "Saved announcement (off)",
        target: quote(title),
        detail: `For ${AUDIENCE[draft.audience].label}, ${draft.active ? "live now" : "not live yet"}`,
        area: "site",
      });
      toast(draft.active ? "Announcement is live" : "Saved. Turn it on when you're ready");
    }
    reset();
  };

  const setActive = (a: Announcement, active: boolean) => {
    act((s) => ({ ...s, announcements: s.announcements.map((x) => (x.id === a.id ? { ...x, active } : x)) }), {
      action: active ? "Turned on announcement" : "Turned off announcement",
      target: quote(a.title),
      detail: `From ${a.active ? "live" : "off"} to ${active ? "live" : "off"}`,
      area: "site",
    });
    if (editing === a.id) setDraft((d) => ({ ...d, active }));
    toast(active ? "Announcement is live" : "Announcement is off");
  };

  const remove = (a: Announcement, reason: string) => {
    act((s) => ({ ...s, announcements: s.announcements.filter((x) => x.id !== a.id) }), {
      action: "Deleted announcement",
      target: quote(a.title),
      detail: reason,
      area: "site",
    });
    if (editing === a.id) reset();
    toast("Announcement deleted");
  };

  const shown = list.filter((a) => (filter === "live" ? a.active : filter === "off" ? !a.active : true));

  // The preview: the draft while writing, else what this kind of wall sees now.
  const nowShowing = live.find((a) => WALLS[a.audience].includes(viewer));
  const preview = composing ? { title: title || "Your title", body: body || "Your message shows here.", audience: draft.audience } : nowShowing;
  const reaches = !preview || WALLS[preview.audience].includes(viewer);

  return (
    <>
      <PageHead
        kicker="Site"
        title="Announcements"
        sub={
          <>
            A short note from the team, taped across the top of walls. {live.length === 0 ? "None live right now." : `${live.length} live right now.`}
          </>
        }
      />

      <div className="adm-site-split">
        <Card title={editingItem ? "Edit announcement" : "New announcement"} aside={editingItem ? <Badge tone="warn">Editing</Badge> : undefined}>
          <form
            ref={formRef}
            className="adm-site-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="adm-field">
              <span className="adm-site-label-row">
                <label htmlFor={`${fid}-title`} className="adm-label">
                  Title
                </label>
                <Count id={`${fid}-title-n`} n={draft.title.length} max={TITLE_MAX} />
              </span>
              <input
                ref={titleRef}
                id={`${fid}-title`}
                aria-describedby={`${fid}-title-n`}
                required
                className="adm-input"
                value={draft.title}
                maxLength={TITLE_MAX}
                placeholder="Wall+ is now ₱49"
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>
            <div className="adm-field">
              <span className="adm-site-label-row">
                <label htmlFor={`${fid}-body`} className="adm-label">
                  Message
                </label>
                <Count id={`${fid}-body-n`} n={draft.body.length} max={BODY_MAX} />
              </span>
              <textarea
                id={`${fid}-body`}
                aria-describedby={`${fid}-body-n`}
                required
                className="adm-input adm-site-textarea"
                rows={3}
                value={draft.body}
                maxLength={BODY_MAX}
                placeholder="Keep it short and friendly. One or two lines is best."
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </div>
            <label className="adm-field">
              <span className="adm-label">Who sees it</span>
              <select className="adm-input" value={draft.audience} onChange={(e) => setDraft({ ...draft, audience: e.target.value as Audience })}>
                {(Object.keys(AUDIENCE) as Audience[]).map((k) => (
                  <option key={k} value={k}>
                    {AUDIENCE[k].label} (about {REACH[k]} walls)
                  </option>
                ))}
              </select>
            </label>
            <Toggle
              checked={draft.active}
              onChange={(active) => setDraft({ ...draft, active })}
              label="Live now"
              sub={draft.active ? "Shows on walls as soon as you save." : "Saved but hidden. Turn it on later."}
            />
            <div className="adm-site-actions">
              {(editingItem || composing) && (
                <button type="button" className="adm-btn is-quiet" onClick={reset}>
                  {editingItem ? "Cancel" : "Clear"}
                </button>
              )}
              <button type="submit" className="adm-btn is-ember" disabled={!canSave}>
                {editingItem ? "Save changes" : draft.active ? "Post announcement" : "Save for later"}
              </button>
            </div>
          </form>
        </Card>

        <Card
          title="Preview"
          aside={<Chips label="See it as" value={viewer} onChange={setViewer} options={[{ value: "free", label: "Free wall" }, { value: "wall-plus", label: "Wall+ wall" }]} />}
        >
          <p className="adm-site-preview-note">
            {composing ? "Your draft, as it will look." : nowShowing ? `What ${viewer === "free" ? "free" : "Wall+"} walls see right now.` : `Nothing is live for ${viewer === "free" ? "free" : "Wall+"} walls.`}
          </p>
          <WallPreview item={preview} dim={!reaches} />
          {!reaches && preview && (
            <p className="adm-site-preview-miss" role="status">
              {viewer === "free" ? "Free" : "Wall+"} walls won&apos;t see this one: it&apos;s for {AUDIENCE[preview.audience].label.toLowerCase()}.
            </p>
          )}
        </Card>
      </div>

      <Card
        title="All announcements"
        aside={
          <Chips
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All", count: list.length },
              { value: "live", label: "Live", count: live.length },
              { value: "off", label: "Off", count: list.length - live.length },
            ]}
          />
        }
      >
        {shown.length === 0 ? (
          <Empty title={filter === "all" ? "No announcements yet" : filter === "live" ? "Nothing is live" : "Nothing is off"}>
            {filter === "all" ? "Write one above. It shows across the top of walls." : "Try another filter."}
          </Empty>
        ) : (
          <ul className="adm-site-list">
            {shown.map((a) => {
              const covered = a.active ? coveredBy(list, a) : [];
              const hidden = covered.length > 0 && covered.length === WALLS[a.audience].length;
              return (
                <li key={a.id} className={`adm-site-item ${editing === a.id ? "is-editing" : ""} ${a.active ? "" : "is-off"}`}>
                  <div className="min-w-0">
                    <div className="adm-site-item-badges">
                      <Badge tone={a.active ? "ok" : "muted"}>{a.active ? "Live" : "Off"}</Badge>
                      <Badge tone={AUDIENCE[a.audience].tone}>{AUDIENCE[a.audience].label}</Badge>
                      {covered.length > 0 && (
                        <Badge tone="warn">{hidden ? "Behind a newer one" : `${covered[0] === "free" ? "Free" : "Wall+"} walls see a newer one`}</Badge>
                      )}
                    </div>
                    <h3 className="adm-site-item-title">{a.title}</h3>
                    <p className="adm-site-item-body">{a.body}</p>
                    <p className="adm-site-item-meta">
                      {shortDate(a.at)} · {agoMs(a.at)} · about {REACH[a.audience]} walls
                    </p>
                  </div>
                  <div className="adm-site-item-actions">
                    <button type="button" className="adm-btn is-small is-quiet" onClick={() => setActive(a, !a.active)}>
                      {a.active ? "Turn off" : "Turn on"}
                    </button>
                    <button type="button" className="adm-btn is-small is-quiet" onClick={() => startEdit(a)} aria-label={`Edit ${a.title}`}>
                      Edit
                    </button>
                    <button type="button" className="adm-btn is-small is-quiet adm-site-danger" onClick={() => setDeleting(a)} aria-label={`Delete ${a.title}`}>
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {deleting && (
        <Confirm
          title="Delete this announcement?"
          body={
            <>
              <b>{deleting.title}</b> comes off every wall and can&apos;t be brought back. To hide it for a while, turn it off instead.
            </>
          }
          confirm="Delete"
          tone="bad"
          reason="Why delete it"
          reasons={["Out of date", "Posted by mistake", "Replaced by a newer one"]}
          onConfirm={(why) => remove(deleting, why)}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}

/** Characters used, out of the most allowed (read with its field, not on every key). */
function Count({ id, n, max }: { id: string; n: number; max: number }) {
  return (
    <span id={id} className={`adm-site-count ${n >= max ? "is-full" : n > max * 0.9 ? "is-near" : ""}`}>
      {n}/{max}
      <span className="sr-only"> characters</span>
    </span>
  );
}

/** The top of a wall, made small: the bar, the taped announcement, a few notes. */
function WallPreview({ item, dim }: { item?: Pick<Announcement, "title" | "body">; dim?: boolean }) {
  return (
    <div
      className={`adm-site-stage ${dim ? "is-dim" : ""}`}
      role="img"
      aria-label={item ? `A wall with the announcement: ${item.title}. ${item.body}` : "A wall with no announcement"}
    >
      <div className="adm-site-bar" aria-hidden>
        <Logo className="text-xl" />
        <span className="adm-site-find">
          <svg viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          Find a wall
        </span>
        <span className="adm-site-burger">
          <i />
          <i />
          <i />
        </span>
      </div>
      {item ? (
        <div className="adm-site-strip">
          <p className="adm-site-strip-from">From Pinnly</p>
          <p className="adm-site-strip-title">{item.title}</p>
          <p className="adm-site-strip-body">{item.body}</p>
          <span className="adm-site-strip-x" aria-hidden>
            ×
          </span>
        </div>
      ) : (
        <p className="adm-site-strip-none">No announcement. Walls look like this.</p>
      )}
      <div className="adm-site-notes" aria-hidden>
        <span style={{ background: "#f6e7a1", rotate: "-3deg" }} />
        <span style={{ background: "#fff", rotate: "2deg" }} />
        <span style={{ background: "#cfe0c7", rotate: "-1deg" }} />
        <span style={{ background: "#e8c9b7", rotate: "4deg" }} />
      </div>
    </div>
  );
}
