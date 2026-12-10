import { HeroWall } from "@/components/HeroWall";
import { Intro } from "@/components/Intro";

const STEPS = [
  {
    title: "Sign in with Google",
    body: "One tap with your Gmail. You need an account to pin anything, so every note has a real name on it.",
  },
  {
    title: "Pin on anyone's wall",
    body: "Leave a note on a friend's wall: a thank-you, a memory, or just hello. Pick a paper and pin it anywhere.",
  },
  {
    title: "Open your own wall",
    body: "Whenever you're ready, choose your photo and style, then share your link or paste it in your bio.",
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <Intro />
      <main className="flex-1">
        <HeroWall />

        <section id="how-it-works" className="border-t border-ink/10">
          <div className="mx-auto w-full max-w-6xl px-6 py-20">
            <h2 className="font-display text-3xl font-bold tracking-tight">How it works</h2>
            <ol className="mt-10 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex flex-col gap-3">
                  <span className="font-mono text-sm text-ember">0{i + 1}</span>
                  <h3 className="font-display text-xl font-semibold">{step.title}</h3>
                  <p className="leading-relaxed text-ink-soft">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-8 font-mono text-xs uppercase tracking-wider text-ink-soft">
        <span>© 2026 Pinnly</span>
        <span>Made in Bohol, PH</span>
      </footer>
    </div>
  );
}
