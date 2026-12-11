import { HeroWall } from "@/components/HeroWall";
import { Intro } from "@/components/Intro";

/* The whole site is one wall; the nav glides between its sections. */
export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <Intro />
      <main className="flex-1">
        <HeroWall />
      </main>
    </div>
  );
}
