import type { Metadata } from "next";
import { TestTill } from "@/components/wall/TestTill";

export const metadata: Metadata = { title: "Test payment · Pinnly", robots: { index: false } };

/* Where paying goes in development, without a PayMongo key. The API doesn't answer it anywhere else. */
export default function Page() {
  return <TestTill />;
}
