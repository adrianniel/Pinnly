import type { Metadata } from "next";
import { Suspense } from "react";
import { Content } from "@/components/admin/Content";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Walls & notes" };

/* Every wall and note on Pinnly: hide what breaks the rules, close a wall for a while. Reads ?tab= and ?q=. */
export default function AdminContentPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
