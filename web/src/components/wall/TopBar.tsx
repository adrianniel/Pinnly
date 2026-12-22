"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass/glass-layer";
import { SPRINGS } from "@/components/liquid-glass/engine";
import { GlassSearch, SEARCH, type GlassSearchItem, type GlassSearchLayer } from "@/components/liquid-glass/glass-search";
import { Logo } from "../Logo";
import type { NewWall } from "../newWall";
import { Avatar } from "./Avatar";
import { Menu, type MenuProps } from "./Menu";
import { travelTo } from "./travel";
import { api, photoUrl } from "../api";
import { useFriends } from "./friends";
import type { Person } from "./model";

/*
 * Across the top of a wall: the logo, "Find a wall" in the middle, and the
 * menu behind the hamburger on the right.
 */

export function TopBar({ me, hidden, ...menu }: { me: NewWall; hidden?: boolean } & Omit<MenuProps, "me" | "onClose">) {
  const [open, setOpen] = useState(false);
  /** Using the search: on a phone it takes the whole bar. */
  const [focused, setFocused] = useState(false);
  /** What's typed: while there is some, the results stay up, and so does the wide search. */
  const [query, setQuery] = useState("");
  const requests = useFriends().incoming.length;
  const searching = focused || query !== "";
  return (
    <header className={`topbar ${hidden ? "is-hidden" : ""} ${searching ? "is-searching" : ""}`}>
      <Link href="/wall" className="topbar-logo" aria-label="Your wall">
        <Logo className="text-2xl sm:text-3xl" />
      </Link>
      <div
        className="topbar-mid"
        onFocus={(e) => e.target.closest(".find") && setFocused(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocused(false)}
      >
        <HomeButton />
        <FindWall me={me} photo={menu.photo ?? null} onQuery={setQuery} />
        {/* On a phone, out of the search (the bar comes back). */}
        <button
          type="button"
          className="find-cancel"
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            // Escape is the kit's own way to empty the field and close it.
            const input = e.currentTarget.parentElement?.querySelector<HTMLInputElement>(".find input");
            input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
            input?.blur();
            setQuery("");
            setFocused(false);
          }}
        >
          Cancel
        </button>
      </div>
      <button type="button" className="topbar-burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}>
        <span />
        <span />
        <span />
        {requests > 0 && <i className="topbar-dot" aria-label={requests === 1 ? "1 friend request" : `${requests} friend requests`} />}
      </button>
      {open && <Menu me={me} onClose={() => setOpen(false)} {...menu} />}
    </header>
  );
}

/**
 * Back to your own wall; on it already, back to the middle of it. Made of
 * the same glass as the search's Friends / Everyone droplets beside it (the
 * search's tint, frost and optics), so it reads as one of them.
 */
function HomeButton() {
  const path = usePathname();
  const router = useRouter();
  return (
    <Link
      href="/wall"
      title="Your wall"
      aria-label="Your wall"
      data-glass-host=""
      className="topbar-home relative grid size-12 shrink-0 place-items-center rounded-full border border-black/10 bg-white/70 text-neutral-900 shadow-sm backdrop-blur-md outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900 [&_svg]:relative [&_svg]:size-5"
      onClick={(e) => {
        e.preventDefault();
        if (path === "/wall") window.dispatchEvent(new Event("wall-home"));
        else travelTo("/wall", router.push, router.prefetch);
      }}
    >
      <GlassLayer material="clear" tint={SEARCH_GLASS.tint} blur={SEARCH_GLASS.blur} swell={false} restHeight={48} optics={SEARCH_GLASS.optics} />
      <HomeIcon />
    </Link>
  );
}

/** GlassSearch's defaults (its tint, blur and OPTICS), passed through the layer's own props. */
const SEARCH_GLASS: { tint: number; blur: number; optics: GlassOptics } = {
  tint: 0.74,
  blur: 3.5,
  optics: {
    outlineColor: "#000000",
    outlineAlpha: 0.13,
    outlineWidth: 0.85,
    inner: 0.25,
    reflection: 0.25,
    caustic: 0.25,
    rim: 0.75,
    mirror: 0.25,
    saturation: 2,
    shadow: 1.74,
    shadowSoftness: 4.17,
    shadowOffset: 1.82,
    shadowFlush: true,
  },
};

const HomeIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 9.2 10 3.5l7 5.7" />
    <path d="M5 8v8.5h3.6V12h2.8v4.5H15V8" />
  </svg>
);

/** The droplets' rhythm: tucked in for 10 s, out for 5 s. */
const DROPLETS_HIDDEN_MS = 10_000;
const DROPLETS_SHOWN_MS = 5000;
/** How long a hover waits before they bud off. */
const DROPLETS_AFTER_MS = 500;

type Found = Person & { private: boolean; closed: boolean };

/** Search walls by username or name: the kit's liquid glass search, with friends and everyone as its layers. */
function FindWall({ me, photo, onQuery }: { me: NewWall; photo: string | null; onQuery?: (query: string) => void }) {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const { friends } = useFriends();

  // Every so often the search lets its Friends and Everyone droplets out for a
  // moment, then takes them back in: 10 s tucked, 5 s out. It does this when
  // hovered, so a hover is played to it, never while someone is using it.
  useEffect(() => {
    const root = boxRef.current?.firstElementChild as HTMLElement | null;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    let playing = false;
    const inUse = () => root.matches(":hover") || root.contains(document.activeElement) || !!root.querySelector("input")?.value;
    const hover = (type: "pointerover" | "pointerout") =>
      root.dispatchEvent(new PointerEvent(type, { pointerType: "mouse", bubbles: true, relatedTarget: type === "pointerout" ? document.body : null }));
    const tucked = () => {
      timer = window.setTimeout(out, DROPLETS_HIDDEN_MS);
    };
    const out = () => {
      if (!inUse()) {
        playing = true;
        hover("pointerover");
      }
      timer = window.setTimeout(back, DROPLETS_SHOWN_MS + DROPLETS_AFTER_MS);
    };
    // Taken back in as gently as they came out: for this one motion the melt
    // runs on the budding-out spring (without its bounce) and the text's room
    // follows over the same time, then the kit's own quick melt comes back.
    let calm = 0;
    const gently = () => {
      const springs = SPRINGS as unknown as Record<string, { omega: number; zeta: number }>;
      const own = { budIn: springs.budIn, rowBackMs: SEARCH.rowBackMs };
      springs.budIn = { omega: SPRINGS.budOut.omega, zeta: 1 };
      SEARCH.rowBackMs = SEARCH.rowMs;
      clearTimeout(calm);
      calm = window.setTimeout(() => {
        springs.budIn = own.budIn;
        SEARCH.rowBackMs = own.rowBackMs;
      }, 1200);
    };
    const back = () => {
      if (playing && !root.matches(":hover")) {
        gently();
        hover("pointerout");
      }
      playing = false;
      tucked();
    };
    tucked();
    return () => {
      clearTimeout(timer);
      clearTimeout(calm);
      if (playing && !root.matches(":hover")) hover("pointerout");
    };
  }, []);

  // "Find friends" in the menu lands here.
  useEffect(() => {
    const focus = () => boxRef.current?.querySelector("input")?.focus();
    window.addEventListener("find-wall", focus);
    return () => window.removeEventListener("find-wall", focus);
  }, []);

  const layers = useMemo<GlassSearchLayer[]>(() => {
    const item = (p: Person, tag = ""): GlassSearchItem => ({
      value: p.username,
      label: p.name || p.username,
      description: `@${p.username}${tag && ` · ${tag}`}`,
      icon: <Avatar person={p} size={28} />,
      keywords: [p.username],
    });
    const you = item({ ...me, photo }, "that's you");
    const isFriend = new Set(friends.map((p) => p.username));
    const search = async (query: string, signal: AbortSignal) => {
      const q = query.trim();
      if (q.replace(/^@/, "").length < 2) return [];
      // Once typing pauses, not on every letter.
      await new Promise((r) => window.setTimeout(r, 220));
      if (signal.aborted) return [];
      const answer = await api<{ walls: Found[] }>(`/walls?q=${encodeURIComponent(q)}`);
      if (!answer.ok) return [];
      return answer.walls.filter((w) => !isFriend.has(w.username)).map((w) => item({ ...w, photo: photoUrl(w.photo) }, w.private ? "Friends only" : w.closed ? "Closed" : ""));
    };
    return [
      { value: "friends", label: "Friends", icon: <PeopleIcon />, items: friends.map((p) => item(p, "Friend")) },
      { value: "walls", label: "Everyone", icon: <WallIcon />, items: [you], search },
    ];
  }, [me, photo, friends]);

  return (
    <div ref={boxRef} className="find min-w-0 flex-1">
      <GlassSearch
        label="Find a wall by name or username"
        placeholder="Find a wall"
        layers={layers}
        limit={6}
        layersAfter={DROPLETS_AFTER_MS}
        className="w-full"
        onQueryChange={onQuery}
        empty="No wall by that name yet."
        onAction={(item) => {
          const href = item.value === me.username ? "/wall" : `/w/${item.value}`;
          if (href === window.location.pathname) window.dispatchEvent(new Event("wall-home"));
          else travelTo(href, router.push, router.prefetch);
        }}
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
