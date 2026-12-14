import type { Metadata } from "next";
import { Suspense } from "react";
import { Reports } from "@/components/admin/Reports";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Reports" };

/* The moderation queue: notes people reported, most urgent first. */
export default function AdminReportsPage() {
  return (
    // Reports reads ?r= and ?q= from the address, so it waits in Suspense.
    <Suspense>
      <Reports />
    </Suspense>
  );
}
