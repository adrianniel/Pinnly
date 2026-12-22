"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { NewWall, PhotoSource } from "../newWall";
import { usePinned, type Account, type AccountChange } from "./account";
import { Avatar } from "./Avatar";
import { LockIcon } from "./LockIcon";
import { MenuIcon, type MenuIconName } from "./MenuIcon";
import { FriendsPanel, PinnedPanel, PlanPanel, ProfilePanel, SettingsPanel, TopicsPanel } from "./MenuPanels";
import { RewardsPanel, useRewards } from "./Rewards";
import { FeedbackPanel } from "./Feedback";
import { useFriends } from "./friends";
import { TRAVEL } from "./travel";
import { signOut } from "../newWall";

/*
 * The menu: a sheet that slides in from the right. Its first page lists
 * everything; each item opens its own page inside it, with a way back.
 */

export type MenuProps = {
  me: NewWall;
  photo?: string | null;
  /** Keep a photo framed and cut in Profile, with what it was cut from. True if it was. */
  onPhoto: (photo: Blob, source: PhotoSource) => Promise<boolean>;
  account: Account;
  setAccount: (change: AccountChange) => Promise<boolean>;
  /** Notes on your wall: no set limit, only the room they take. */
  noteCount: number;
  /** Edit mode, on your own wall; elsewhere the item goes there. */
  onEdit?: () => void;
  onUpgrade: () => void;
  /** Notes on your wall under each topic. */
  topicCounts?: Record<string, number>;
  /** See only one topic's notes, on your own wall; elsewhere it goes there. */
  onTopic?: (topic: string) => void;
  onClose: () => void;
};

type View = "home" | "profile" | "topics" | "pinned" | "friends" | "rewards" | "plan" | "settings" | "feedback";

export function Menu(props: MenuProps) {
  const { me, photo, account, onEdit, onTopic, onClose, noteCount } = props;
  const plus = account.plan === "plus";
  const router = useRouter();
  const [view, setView] = useState<View>("home");
  const pinned = usePinned();
  const { friends, incoming } = useFriends();
  const rewardSub = useRewardSub(friends.length);
  const [leaving, setLeaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // The latest onClose, for the listeners added once below; and the close under way, if any.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const closing = useRef(0);
  useEffect(() => () => clearTimeout(closing.current), []);
  const close = () => {
    if (closing.current) return;
    setLeaving(true);
    closing.current = window.setTimeout(() => closeRef.current(), 220);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    // Off to another wall: the menu gets out of the way so the trip shows.
    window.addEventListener(TRAVEL, close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener(TRAVEL, close);
    };
  }, []);
  useEffect(() => panelRef.current?.focus(), [view]);
  // While it's open, Pako steps out of the way (see PakoBuddy).
  useEffect(() => {
    document.documentElement.classList.add("menu-open");
    return () => document.documentElement.classList.remove("menu-open");
  }, []);

  const titles: Record<View, string> = {
    home: "Menu",
    profile: "Profile",
    topics: "Topics",
    pinned: "My pinned notes",
    friends: "Friends",
    rewards: "Rewards",
    plan: "Plan & add-ons",
    settings: "Settings",
    feedback: "Feedback & suggestions",
  };

  return (
    <div className={`menu-back ${leaving ? "is-leaving" : ""}`} onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <aside ref={panelRef} className="menu" role="dialog" aria-modal aria-label={titles[view]} tabIndex={-1}>
        <div className="menu-head">
          {view === "home" ? (
            <span className="join-label">Menu</span>
          ) : (
            <button type="button" className="menu-back-btn" onClick={() => setView("home")}>
              ← {titles[view]}
            </button>
          )}
          <button type="button" className="sheet-close" aria-label="Close menu" onClick={close}>
            ×
          </button>
        </div>

        {view === "home" && (
          <div className="menu-page is-home">
            <button type="button" className="menu-me" onClick={() => setView("profile")}>
              <Avatar person={{ ...me, photo }} size={52} />
              <span>
                <b>{me.name}</b>
                <small>@{me.username}</small>
              </span>
              <em className={`plan-chip is-${account.plan}`}>{plus ? "Wall+" : "Free"}</em>
            </button>

            <Group label="Your wall">
              {onEdit ? (
                <Item
                  icon="edit"
                  title="Edit my wall"
                  sub="Move notes around, or delete one"
                  onClick={() => {
                    close();
                    window.setTimeout(onEdit, 240);
                  }}
                />
              ) : (
                <Item icon="edit" title="Edit my wall" sub="Move notes around, or delete one" href="/wall?edit=1" />
              )}
              <Item icon="topics" title="Topics" sub={plus ? "Sort your notes, see one topic at a time" : "Sort your notes by topic"} locked={!plus} onClick={() => setView("topics")} />
              <Item
                icon="plan"
                title="Plan & add-ons"
                sub={plus ? "Wall+ · extensions, Reveal" : `Free · ${noteCount} note${noteCount === 1 ? "" : "s"} pinned`}
                onClick={() => setView("plan")}
              />
            </Group>

            <Group label="People">
              <Item icon="friends" title="Friends" sub="Your friends, and requests" badge={incoming.length} onClick={() => setView("friends")} />
              <Item icon="rewards" title="Rewards" sub={rewardSub} onClick={() => setView("rewards")} />
              <Item icon="pinned" title="My pinned notes" sub="Notes you left on other walls" count={pinned?.length} onClick={() => setView("pinned")} />
            </Group>

            <Group label="Account">
              <Item icon="profile" title="Profile" sub="Photo, bio, who can see your wall" onClick={() => setView("profile")} />
              <Item icon="settings" title="Settings" sub="Username, password, close or delete" onClick={() => setView("settings")} />
              <Item icon="feedback" title="Feedback & suggestions" sub="Ideas or problems, straight to the Pinnly team" onClick={() => setView("feedback")} />
            </Group>

            <LogOut username={me.username} />
          </div>
        )}

        {view !== "home" && (
          <div className="menu-page">
            {view === "profile" && <ProfilePanel {...props} onPlans={() => setView("plan")} />}
            {view === "topics" && (
              <TopicsPanel
                {...props}
                onView={(topic) => {
                  close();
                  window.setTimeout(() => (onTopic ? onTopic(topic) : router.push(`/wall?topic=${encodeURIComponent(topic)}`)), 240);
                }}
              />
            )}
            {view === "pinned" && <PinnedPanel pinned={pinned} />}
            {view === "friends" && (
              <FriendsPanel
                onFind={() => {
                  close();
                  window.setTimeout(() => window.dispatchEvent(new Event("find-wall")), 240);
                }}
              />
            )}
            {view === "rewards" && (
              <RewardsPanel
                username={me.username}
                onExtend={props.onUpgrade}
                onFind={() => {
                  close();
                  window.setTimeout(() => window.dispatchEvent(new Event("find-wall")), 240);
                }}
              />
            )}
            {view === "plan" && <PlanPanel {...props} />}
            {view === "settings" && <SettingsPanel {...props} />}
            {view === "feedback" && <FeedbackPanel username={me.username} />}
          </div>
        )}
      </aside>
    </div>
  );
}

/** The next reward, and how far off it is. */
function useRewardSub(friends: number) {
  const next = useRewards().find((r) => friends < r.at);
  if (!next) return "Both rewards unlocked";
  return `${friends} of ${next.at} friends for ${next.short}`;
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="menu-group">
      <p className="menu-group-label">{label}</p>
      <nav className="menu-list">{children}</nav>
    </section>
  );
}

/** Log out, asked once: it signs this device out of the wall. */
function LogOut({ username }: { username: string }) {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = async () => {
    setBusy(true);
    setFailed(false);
    if (await signOut()) return router.push("/");
    setBusy(false);
    setFailed(true);
  };
  return (
    <div className={`menu-out-wrap ${sure ? "is-sure" : ""}`}>
      {sure ? (
        <div className="menu-out-ask" role="group" aria-label="Log out?">
          <p>
            Log out of <b>@{username}</b> on this device?
          </p>
          {failed && <p role="alert">Couldn&apos;t reach Pinnly, so you&apos;re still logged in. Try again.</p>}
          <div className="flex items-center gap-2">
            <button type="button" className="menu-out-yes" disabled={busy} onClick={leave}>
              {busy ? "Logging out…" : "Log out"}
            </button>
            <button type="button" className="menu-out-no" onClick={() => setSure(false)}>
              Stay
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="menu-out" onClick={() => setSure(true)}>
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 2.5H3.5v11H6M10.5 5l3 3-3 3M13.5 8H6" />
          </svg>
          Log out
        </button>
      )}
    </div>
  );
}

function Item({
  icon,
  title,
  sub,
  onClick,
  href,
  badge,
  count,
  locked,
}: {
  icon: MenuIconName;
  title: string;
  sub: string;
  onClick?: () => void;
  href?: string;
  badge?: number;
  count?: number;
  /** A Wall+ page: still opens, to show what it has. */
  locked?: boolean;
}) {
  const body: ReactNode = (
    <>
      <span className="menu-icon" aria-hidden>
        <MenuIcon name={icon} />
      </span>
      <span className="menu-text">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      {locked ? (
        <em className="menu-lock">
          <LockIcon /> Wall+
        </em>
      ) : badge ? (
        <em className="menu-badge">{badge}</em>
      ) : count ? (
        <em className="menu-count">{count}</em>
      ) : null}
      <span className="menu-arrow" aria-hidden>
        ›
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="menu-item">
      {body}
    </Link>
  ) : (
    <button type="button" className="menu-item" onClick={onClick}>
      {body}
    </button>
  );
}
