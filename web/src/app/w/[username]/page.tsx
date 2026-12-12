import type { Metadata } from "next";
import { Suspense } from "react";
import { VisitWall } from "@/components/wall/VisitWall";

export async function generateMetadata(props: PageProps<"/w/[username]">): Promise<Metadata> {
  const { username } = await props.params;
  return { title: `@${decodeURIComponent(username)}'s wall · Pinnly` };
}

/* Someone's wall, as a visitor sees it: read it, and pin a note. */
export default function Page(props: PageProps<"/w/[username]">) {
  return (
    <Suspense fallback={<div className="mywall" />}>
      <Wall params={props.params} />
    </Suspense>
  );
}

async function Wall({ params }: { params: PageProps<"/w/[username]">["params"] }) {
  const { username } = await params;
  return <VisitWall username={decodeURIComponent(username)} />;
}
