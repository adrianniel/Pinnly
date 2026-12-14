import type { Metadata } from "next";
import { Announcements } from "@/components/admin/Announcements";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Announcements" };

/* Messages from the team, taped across the top of walls. */
export default function AnnouncementsPage() {
  return <Announcements />;
}
