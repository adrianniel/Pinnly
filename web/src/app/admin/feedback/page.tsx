import type { Metadata } from "next";
import { Suspense } from "react";
import { FeedbackInbox } from "@/components/admin/FeedbackInbox";

// Behind the admin gate (checked in the browser), so it waits by design.
export const instant = false;

export const metadata: Metadata = { title: "Feedback" };

/* Feedback & suggestions sent from the site menu. The inbox reads ?f= to open one. */
export default function AdminFeedbackPage() {
  return (
    <Suspense fallback={null}>
      <FeedbackInbox />
    </Suspense>
  );
}
