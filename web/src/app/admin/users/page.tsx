import type { Metadata } from "next";
import { Suspense } from "react";
import { Users } from "@/components/admin/Users";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Users" };

/* Every account: find one, see what they've done, and act on it. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <Users />
    </Suspense>
  );
}
