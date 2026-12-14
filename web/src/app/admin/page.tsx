import type { Metadata } from "next";
import { Overview } from "@/components/admin/Overview";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Overview" };

/* The admin's home: today at a glance, and what needs a look first. */
export default function AdminHomePage() {
  return <Overview />;
}
