"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Logo } from "../Logo";
import type { NewWall } from "../newWall";
import { Avatar } from "./Avatar";
import { Menu, type MenuProps } from "./Menu";
import { FRIENDS, PEOPLE, WALLS } from "./sample";

/*
 * Across the top of a wall: the logo, "Find a wall" in the middle, and the
 * menu behind the hamburger on the right.
 */

export function TopBar({ me, hidden, ...menu }: { me: NewWall; hidden?: boolean } & Omit<MenuProps, "me" | "onClose">) {
  const [open, setOpen] = useState(false);
  return (
    <header className={`topbar ${hidden ? "is-hidden" : ""}`}>
      <Link href="/wall" className="topbar-logo" aria-label="Your wall">
        <Logo className="text-2xl sm:text-3xl" />
      </Link>
      <FindWall me={me} />
      <button type="button" className="topbar-burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}>
        <span />
        <span />
        <span />
        {(menu.requests ?? 0) > 0 && <i className="topbar-dot" aria-label={`${menu.requests} friend requests`} />}
      </button>
      {open && <Menu me={me} onClose={() => setOpen(false)} {...menu} />}
    </header>
  );
}

/** Search walls by username or name. */
function FindWall({ me }: { me: NewWall }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const list = useId();

  // "Find friends" in the menu lands here.
  useEffect(() => {
    const focus = () => inputRef.current?.focus();
    window.addEventListener("find-wall", focus);
    return () => window.removeEventListener("find-wall", focus);
  }, []);

  const term = q.trim().replace(/^@/, "").toLowerCase();
  const results = term ? PEOPLE.filter((p) => p.username.includes(term) || p.name.toLowerCase().includes(term)).slice(0, 6) : FRIENDS;
  const isMe = term && me.username.toLowerCase().startsWith(term);

  const go = (username: string) => {
    setOpen(false);
    setQ("");
    inputRef.current?.blur();
    router.push(username === me.username ? "/wall" : `/w/${username}`);
  };

  return (
    <div className="find" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <label className="find-box">
        <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="M13 13l4 4" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          value={q}
          placeholder="Find a wall"
          aria-label="Find a wall by username"
          role="combobox"
          aria-expanded={open}
          aria-controls={list}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setPick(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setPick((p) => Math.min(results.length - 1, p + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setPick((p) => Math.max(0, p - 1));
            } else if (e.key === "Enter" && results[pick]) go(results[pick].username);
            else if (e.key === "Escape") inputRef.current?.blur();
          }}
        />
      </label>
      {open && (
        <div id={list} className="find-list" role="listbox" aria-label="Walls">
          <p className="join-label">{term ? "Walls" : "Your friends"}</p>
          {isMe && (
            <button type="button" className="find-row" onClick={() => go(me.username)}>
              <Avatar person={{ name: me.name, username: me.username, tint: "#e9e0cc" }} size={34} />
              <span>
                <b>{me.name}</b>
                <small>@{me.username} · that&apos;s you</small>
              </span>
            </button>
          )}
          {results.map((p, i) => {
            const w = WALLS[p.username];
            const tag = w?.friendship === "friends" ? "Friend" : w?.private ? "Friends only" : w?.closed ? "Closed" : "";
            return (
              <button key={p.username} type="button" role="option" aria-selected={i === pick} className="find-row" onMouseEnter={() => setPick(i)} onClick={() => go(p.username)}>
                <Avatar person={p} size={34} />
                <span>
                  <b>{p.name}</b>
                  <small>@{p.username}</small>
                </span>
                {tag && <em>{tag}</em>}
              </button>
            );
          })}
          {term && !results.length && !isMe && <p className="find-none">No wall called @{term} yet.</p>}
        </div>
      )}
    </div>
  );
}
