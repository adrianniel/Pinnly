"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { NewWall, PhotoSource } from "../newWall";
import type { Account } from "./account";
import { Avatar } from "./Avatar";
import { FriendsPanel, PinnedPanel, PlanPanel, ProfilePanel, SettingsPanel } from "./MenuPanels";
import { PINNED_BY_ME } from "./sample";
import { TRAVEL } from "./travel";
import { signOut } from "../newWall";

/*
 * The menu: a sheet that slides in from the right. Its first page lists
 * everything; each item opens its own page inside it, with a way back.
 */

export type MenuProps = {
  me: NewWall;
  photo?: string | null;
  /** Keep a photo framed and cut in Profile, with what it was cut from. */
  onPhoto?: (photo: Blob, source: PhotoSource) => Promise<void>;
  account: Account;
  setAccount: (change: Partial<Account>) => void;
  /** Notes on your wall, of the 30 a free wall holds. */
  noteCount: number;
  requests?: number;
  /** Edit mode, on your own wall; elsewhere the item goes there. */
  onEdit?: () => void;
  onUpgrade: () => void;
  onClose: () => void;
};

type View = "home" | "profile" | "pinned" | "friends" | "plan" | "settings";

export function Menu(props: MenuProps) {
  const { me, photo, account, onEdit, onClose, noteCount, requests = 0 } = props;
  const [view, setView] = useState<View>("home");
  const [leaving, setLeaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setLeaving(true);
    window.setTimeout(onClose, 220);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => panelRef.current?.focus(), [view]);

  const titles: Record<View, string> = {
    home: "Menu",
    profile: "Profile",
    pinned: "My pinned notes",
    friends: "Friends",
    plan: "Plan & add-ons",
    settings: "Settings",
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
          <>
            <button type="button" className="menu-me" onClick={() => setView("profile")}>
              <Avatar person={{ name: me.name, username: me.username, tint: "#e9e0cc" }} photo={photo} size={52} />
              <span>
                <b>{me.name}</b>
                <small>@{me.username}</small>
              </span>
              <em className={`plan-chip is-${account.plan}`}>{account.plan === "plus" ? "Wall+" : "Free"}</em>
            </button>
            <nav className="menu-list">
              <Item icon="👤" title="Profile" sub="Photo, bio, who can see your wall" onClick={() => setView("profile")} />
              {onEdit ? (
                <Item
                  icon="✋"
                  title="Edit my wall"
                  sub="Move notes around, or delete one"
                  onClick={() => {
                    close();
                    window.setTimeout(onEdit, 240);
                  }}
                />
              ) : (
                <Item icon="✋" title="Edit my wall" sub="Move notes around, or delete one" href="/wall?edit=1" />
              )}
              <Item icon="📌" title="My pinned notes" sub="Notes you left on other walls" count={PINNED_BY_ME.length} onClick={() => setView("pinned")} />
              <Item icon="🫂" title="Friends" sub="Your friends, and requests" badge={requests} onClick={() => setView("friends")} />
              <Item
                icon="✨"
                title="Plan & add-ons"
                sub={account.plan === "plus" ? "Wall+ · extensions, Reveal" : `Free · ${noteCount} of 30 notes`}
                onClick={() => setView("plan")}
              />
              <Item icon="⚙️" title="Settings" sub="Username, password, close or delete" onClick={() => setView("settings")} />
            </nav>
            <Link href="/" className="menu-out" onClick={signOut}>
              Log out
            </Link>
          </>
        )}

        {view === "profile" && <ProfilePanel {...props} onPlans={() => setView("plan")} />}
        {view === "pinned" && <PinnedPanel />}
        {view === "friends" && (
          <FriendsPanel
            onFind={() => {
              close();
              window.setTimeout(() => window.dispatchEvent(new Event("find-wall")), 240);
            }}
          />
        )}
        {view === "plan" && <PlanPanel {...props} />}
        {view === "settings" && <SettingsPanel {...props} />}
      </aside>
    </div>
  );
}

function Item({ icon, title, sub, onClick, href, badge, count }: { icon: string; title: string; sub: string; onClick?: () => void; href?: string; badge?: number; count?: number }) {
  const body: ReactNode = (
    <>
      <span className="menu-icon" aria-hidden>
        {icon}
      </span>
      <span className="menu-text">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      {badge ? <em className="menu-badge">{badge}</em> : count ? <em className="menu-count">{count}</em> : null}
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
