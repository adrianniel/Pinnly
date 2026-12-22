"use client";

import { useEffect, useState } from "react";
import { api } from "../api";
import { useSite } from "../site";
import { reloadMine, useMine } from "./account";
import { useFriends } from "./friends";
import type { Side } from "./model";

/*
 * Paying. The API makes the page to pay on (SikatPay's, or a pretend one in
 * development) and the browser goes there; it comes back to /wall?pay=…, and
 * the API says whether it's through. Nothing is given on this side.
 */

export type Payment = {
  id: string;
  what: "extension" | "reveal";
  side: Side | null;
  /** The note a Reveal is for. */
  note: string | null;
  /** In pesos; 0 for a reward. */
  amount: number;
  status: "pending" | "paid" | "failed" | "refunded";
  /** They have what it was for. */
  given: boolean;
  at: string;
};
type Want = { what: "extension"; side: Side } | { what: "reveal"; note: string };

/** Which free ones from friends are waiting to be used. */
export function useFree() {
  const { rewards } = useSite();
  const { me, account } = useMine();
  const friends = useFriends().friends.length;
  const ready = (what: Payment["what"]) => !!me && friends >= rewards[what] && !account.claimed.includes(what);
  return { extension: ready("extension"), reveal: ready("reveal") };
}

/** Buy something, or use a free one. */
export function usePay() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Back with the browser's own button: the page is as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const fail = (message: string) => {
    setBusy(false);
    setError(message);
  };
  return {
    busy,
    error,
    async buy(want: Want) {
      setBusy(true);
      setError("");
      const answer = await api<{ url?: string; paid?: string }>("/pay/checkout", want);
      if (!answer.ok) return fail(answer.message);
      // Stays busy: the page is on its way out. Paid before, it only needed picking up.
      window.location.assign(answer.url ?? `/wall?pay=${answer.paid}`);
    },
    async claim(want: Want): Promise<Payment | null> {
      setBusy(true);
      setError("");
      const answer = await api<{ payment: Payment }>("/pay/reward", want);
      if (!answer.ok) {
        fail(answer.message);
        return null;
      }
      await reloadMine();
      setBusy(false);
      return answer.payment;
    },
  };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Back from the page to pay on: what came of it. It may take a few seconds to go through. */
export async function backFromPaying(id: string, cancelled: boolean): Promise<Payment | null> {
  let last: Payment | null = null;
  for (let i = 0; i < (cancelled ? 1 : 6); i++) {
    if (i) await wait(2000);
    const answer = await api<{ payment: Payment }>(`/pay/${encodeURIComponent(id)}/check`, {});
    if (!answer.ok) continue;
    last = answer.payment;
    if (last.status !== "pending") break;
  }
  if (last?.given) await reloadMine();
  return last;
}

export const addedText = (side: Side | null) => `Your wall is bigger: 1,200 × 1,200 px more ${side === "top" ? "at the top" : side === "bottom" ? "at the bottom" : `on the ${side}`}.`;
