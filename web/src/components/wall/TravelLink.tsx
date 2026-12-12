"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps } from "react";
import { travelTo } from "./travel";

/** A link to a wall that gets there the landing page's way: this wall glides off, that one glides in. */
export function TravelLink({ href, onClick, ...rest }: ComponentProps<typeof Link> & { href: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        travelTo(href, router.push, router.prefetch);
      }}
      {...rest}
    />
  );
}
