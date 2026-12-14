import type { Metadata } from "next";
import { Audit } from "@/components/admin/Audit";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Audit log" };

/* Everything the admin did, in order. */
export default function AuditPage() {
  return <Audit />;
}
