"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { GlassButton } from "@/components/liquid-glass/glass-button";
import { GlassSearch, type GlassSearchItem, type GlassSearchLayer } from "@/components/liquid-glass/glass-search";
import { Logo } from "../Logo";
import type { NewWall } from "../newWall";
import { Avatar } from "./Avatar";
import { Menu, type MenuProps } from "./Menu";
import { FRIENDS, PEOPLE, WALLS, type Person } from "./sample";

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
      <div className="topbar-mid">
        <HomeButton />
        <FindWall me={me} />
      </div>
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

/** Back to your own wall; on it already, back to the middle of it. */
function HomeButton() {
  const path = usePathname();
  return (
    <GlassButton asChild size="lg" className="w-12 !px-0" aria-label="Your wall">
      <Link
        href="/wall"
        title="Your wall"
        onClick={(e) => {
          if (path !== "/wall") return;
          e.preventDefault();
          window.dispatchEvent(new Event("wall-home"));
        }}
      >
        <HomeIcon />
      </Link>
    </GlassButton>
  );
}

const HomeIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 9.2 10 3.5l7 5.7" />
    <path d="M5 8v8.5h3.6V12h2.8v4.5H15V8" />
  </svg>
);

/** Search walls by username or name: the kit's liquid glass search, with friends and everyone as its layers. */
function FindWall({ me }: { me: NewWall }) {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);

  // "Find friends" in the menu lands here.
  useEffect(() => {
    const focus = () => boxRef.current?.querySelector("input")?.focus();
    window.addEventListener("find-wall", focus);
    return () => window.removeEventListener("find-wall", focus);
  }, []);

  const layers = useMemo<GlassSearchLayer[]>(() => {
    const item = (p: Person): GlassSearchItem => {
      const w = WALLS[p.username];
      const tag = w?.friendship === "friends" ? "Friend" : w?.private ? "Friends only" : w?.closed ? "Closed" : "";
      return { value: p.username, label: p.name, description: `@${p.username}${tag ? ` · ${tag}` : ""}`, icon: <Avatar person={p} size={28} />, keywords: [p.username] };
    };
    const you: GlassSearchItem = {
      value: me.username,
      label: me.name || me.username,
      description: `@${me.username} · that's you`,
      icon: <Avatar person={{ name: me.name, username: me.username, tint: "#e9e0cc" }} size={28} />,
      keywords: [me.username],
    };
    return [
      { value: "friends", label: "Friends", icon: <PeopleIcon />, items: FRIENDS.map(item) },
      { value: "walls", label: "Everyone", icon: <WallIcon />, items: [you, ...PEOPLE.filter((p) => !FRIENDS.includes(p)).map(item)] },
    ];
  }, [me]);

  return (
    <div ref={boxRef} className="find min-w-0 flex-1">
      <GlassSearch
        label="Find a wall by name or username"
        placeholder="Find a wall"
        layers={layers}
        limit={6}
        className="w-full"
        empty="No wall by that name yet."
        onAction={(item) => router.push(item.value === me.username ? "/wall" : `/w/${item.value}`)}
      />
    </div>
  );
}

const PeopleIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
    <circle cx="7.5" cy="7" r="3" />
    <path d="M2 17c.6-3 2.8-4.6 5.5-4.6S12.4 14 13 17M13.5 4.2a3 3 0 0 1 0 5.6M15 12.6c1.6.6 2.6 2.1 3 4.4" />
  </svg>
);

const WallIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="14" height="14" rx="1.5" />
    <path d="M6.5 7h4M6.5 10h7M6.5 13h5" strokeLinecap="round" />
  </svg>
);
