import type { Metadata } from "next";
import { Income } from "@/components/admin/Income";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Income" };

/* Money in: sales, refunds and who's paying. */
export default function IncomePage() {
  return <Income />;
}
