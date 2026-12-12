import type { Metadata } from "next";
import { MyWall } from "@/components/MyWall";

export const metadata: Metadata = {
  title: "Your wall · Pinnly",
};

/* A new wall, right after sign-up: put up, revealed, then a tour if you like. */
export default function WallPage() {
  return <MyWall />;
}
