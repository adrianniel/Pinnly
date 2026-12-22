"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../api";
import { peso } from "../site";
import type { Payment } from "./pay";

/** The pretend page to pay on: one button pays, the other doesn't. No money moves. */
export function TestTill() {
  const router = useRouter();
  /** A string is why it can't be shown; undefined while it loads. */
  const [payment, setPayment] = useState<Payment | string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id") ?? "";
    api<{ payment: Payment }>(`/pay/test/${encodeURIComponent(id)}`).then((a) => setPayment(a.ok ? a.payment : a.message));
  }, []);

  if (payment === undefined) return <main className="mywall" />;
  const open = typeof payment !== "string" && payment.status === "pending";
  const pay = async () => {
    if (typeof payment === "string") return;
    setBusy(true);
    const answer = await api(`/pay/test/${payment.id}`, { method: "gcash" });
    if (answer.ok) return router.push(`/wall?pay=${payment.id}`);
    setBusy(false);
    setPayment(answer.message);
  };
  return (
    <main className="mywall grid place-items-center p-6">
      <div className="join-card w-full max-w-sm">
        <p className="join-label">Test payment</p>
        {open ? (
          <>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">{payment.what === "reveal" ? "Reveal" : "Wall+ extension"}</h1>
            <p className="mt-2 font-display text-3xl font-bold tracking-tight">{peso(payment.amount)}</p>
            <p className="join-note mt-3">This stands in for the real payment page. No money moves.</p>
            <button type="button" className="join-submit mt-4 w-full" onClick={pay} disabled={busy}>
              {busy ? "Paying…" : "Pretend to pay"}
            </button>
            <p className="mt-3 text-center">
              <a className="join-link" href={`/wall?pay=${payment.id}&cancel=1`}>
                Cancel
              </a>
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">Nothing to pay here</h1>
            <p className="mt-2 text-ink-soft">{typeof payment === "string" ? payment : "This one is finished already."}</p>
            <Link href="/wall" className="join-submit mt-4 inline-block">
              Back to my wall
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
