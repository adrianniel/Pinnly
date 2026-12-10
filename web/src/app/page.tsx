import Link from "next/link";
import { Pako } from "@/components/Pako";
import { WallPreview } from "@/components/WallPreview";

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
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-bold tracking-tight">
          <Pako className="size-7" />
          Pinnly
        </Link>
        <button
          type="button"
          className="rounded-full border border-ink/20 px-4 py-2 text-sm font-medium transition-colors hover:bg-ink hover:text-cream"
        >
          Sign in
        </button>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-6 pb-20 pt-10 md:grid-cols-[1fr_1.1fr] md:pt-16">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-ink-soft">
              A wall for every one of us
            </p>
            <h1 className="mt-4 font-display text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl">
              Your Personal Wall for Everyone&apos;s Words
            </h1>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-soft">
              Open a wall with your photo in the middle and let the people who
              know you pin their notes around it. Share the link anywhere.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="rounded-full bg-ember px-6 py-3 font-medium text-on-ember shadow-sm transition-colors hover:bg-ember-hot"
              >
                Continue with Google
              </button>
              <a
                href="#how-it-works"
                className="rounded-full px-5 py-3 font-medium underline-offset-4 hover:underline"
              >
                How it works
              </a>
            </div>
          </div>

          <WallPreview />
        </section>

        <section id="how-it-works" className="border-t border-ink/10 bg-cream-deep/60">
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
