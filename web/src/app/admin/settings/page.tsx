import type { Metadata } from "next";
import { SiteSettings } from "@/components/admin/SiteSettings";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Site settings" };

/* How Pinnly runs: switches, safety, prices, rewards, admin security. */
export default function SettingsPage() {
  return <SiteSettings />;
}
