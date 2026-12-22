"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { Pako } from "./Pako";
import { useSite } from "./site";

/** Around every page: "back soon" while the team has the site in maintenance. The admin side stays open, and so does the way in to it. */
export function SiteGate({ children }: { children: ReactNode }) {
  return useSite().maintenance ? <Down>{children}</Down> : children;
}

/** Apart, as the address is only known in the browser: asking for it above would keep every page from being made ahead. */
function Down({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [team, setTeam] = useState(false);
  if (path.startsWith("/admin") || (team && path === "/")) return children;
  return (
    <main className="mywall grid place-items-center p-6">
      <div className="join-card max-w-sm text-center">
        <Logo className="text-3xl" />
        <Pako className="mx-auto mt-4 size-20 text-ink" />
        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight">Back soon</h1>
        <p className="mt-2 text-ink-soft">Pinnly is taking a short break while we fix something up. Your wall and notes are safe. This page opens by itself when we&apos;re back.</p>
        <button
          type="button"
          className="join-link mt-5"
          onClick={() => {
            setTeam(true);
            router.push("/#join");
          }}
        >
          Team log in
        </button>
      </div>
    </main>
  );
}
