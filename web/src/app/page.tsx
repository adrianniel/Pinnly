import { HeroWall } from "@/components/HeroWall";
import { HowItWorks } from "@/components/HowItWorks";
import { Intro } from "@/components/Intro";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <Intro />
      <main className="flex-1">
        <HeroWall />

        <HowItWorks />
      </main>

      <footer className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-8 font-mono text-xs uppercase tracking-wider text-ink-soft">
        <span>© 2026 Pinnly</span>
        <span>Made in Bohol, PH</span>
      </footer>
    </div>
  );
}
