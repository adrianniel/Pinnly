import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = {
  title: { default: "Admin · Pinnly", template: "%s · Admin · Pinnly" },
  robots: { index: false, follow: false },
};

/* The admin side: only the team account gets past the shell's gate. */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminShell>{children}</AdminShell>;
}
