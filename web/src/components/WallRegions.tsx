/*
 * Pricing and About, each on its own far-off part of the wall. Pricing is two
 * cards pinned side by side; on a phone they swipe one at a time, like How it
 * works. Pako has a word about each.
 */

type Plan = {
  name: string;
  price: string;
  per: string;
  size: string;
  lead?: string;
  perks: string[];
  tilt: number;
  pako: string;
};

const PLANS: Plan[] = [
  {
    name: "Free",
    price: "₱0",
    per: "free, for good",
    size: "A 1,000 × 1,200 px wall, room for about 30 notes.",
    perks: [
      "Your own photo in the middle of your wall",
      "Share your wall with friends",
      "Share any note as a story, with your wall's link and Pinnly on it",
      "Move your notes around your wall",
      "Delete up to 5 notes",
    ],
    tilt: -1.5,
    pako: "Free, and plenty to start.",
  },
  {
    name: "Wall+",
    price: "₱49",
    per: "one-time, per wall extension",
    size: "Each one adds another 1,000 × 1,200 px, room for about 30 more notes. One doubles your wall to about 60.",
    lead: "Everything in Free, plus:",
    perks: [
      "Delete any note you don't want, trolls included",
      "See the hint an anonymous sender left",
      "Share a note as a story on your own photo, pinned in the corner",
      "React to the notes on your wall",
      "Categories: friends tag their notes, and anyone can filter your wall by them",
    ],
    tilt: 1.5,
    pako: "More room, more fun.",
  },
];

export function PricingRegion() {
  return (
    <div className="region-stack">
      <h2 id="pricing-title" tabIndex={-1} data-spot="pricing-title" data-say="Pricing! The easy part." className="tape-label font-display text-4xl font-bold tracking-tight">
        Pricing
      </h2>
      <div className="relative w-full">
      {/* A strip of tape stuck across both plans, tying them together. On a
          phone its end peeks in from the edge, a hint there's more to swipe to. */}
      <span className="price-tape" aria-hidden>
        <span>more room</span>
        <svg viewBox="0 0 28 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 6c6-3 12 3 22 0M19 2l5 4-5 4" />
        </svg>
      </span>
      <ul className="grid w-full grid-cols-2 items-start gap-10">
        {PLANS.map((plan, i) => (
          <li
            key={plan.name}
            className="region-card price-card"
            data-spot={`price-${i}`}
            data-say={plan.pako}
            style={{ "--tilt": `${plan.tilt}deg` } as React.CSSProperties}
          >
            <h3 className="font-display text-xl font-bold tracking-tight">{plan.name}</h3>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="font-display text-4xl font-bold tracking-tight">{plan.price}</span>
              <span className="text-sm text-ink-soft">{plan.per}</span>
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">{plan.size}</p>
            {plan.lead && <p className="mt-4 text-sm font-semibold">{plan.lead}</p>}
            <ul className={`${plan.lead ? "mt-2" : "mt-4"} space-y-2`}>
              {plan.perks.map((perk) => (
                <li key={perk} className="price-perk">
                  <CheckMark />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      </div>
    </div>
  );
}

function CheckMark() {
  return (
    <svg className="price-check" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="8" fill="var(--color-ember)" />
      <path d="m4.6 8.2 2.2 2.2 4.6-4.8" stroke="var(--color-on-ember)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* About: where Pinnly came from, what it's for, and how walls stay kind. */
const ABOUT: { title: string; body: string; tilt: number; pako: string; link?: { href: string; label: string } }[] = [
  {
    title: "Where it started",
    body: "Pinnly began as a pinboard on Niel's portfolio, where visitors pinned notes and I kept watch. People loved leaving kind words for each other, so it grew into a wall anyone can have.",
    tilt: -1.5,
    pako: "I started on Niel's portfolio!",
    link: { href: "https://nieladrian.vercel.app/board", label: "See the first pinboard" },
  },
  {
    title: "What it's for",
    body: "To let the people around you speak: what kind of person you are, a thank-you, or the compliment they never said out loud. It helps you see yourself through their eyes, all on one wall with your photo in the middle.",
    tilt: 1.5,
    pako: "Words worth keeping.",
  },
  {
    title: "Kept kind",
    body: "Anyone signed in can pin, with their name or anonymously. Your wall is yours: move notes around, and take down the ones that don't belong there.",
    tilt: -1,
    pako: "I keep the trolls away.",
  },
];

export function AboutRegion() {
  return (
    <div className="region-stack">
      <h2 id="about-title" tabIndex={-1} data-spot="about-title" data-say="A little about us." className="tape-label font-display text-4xl font-bold tracking-tight">
        About
      </h2>
      <ul className="grid w-full grid-cols-3 items-start gap-10">
        {ABOUT.map((card, i) => (
          <li
            key={card.title}
            className="region-card about-card"
            data-spot={`about-${i}`}
            data-say={card.pako}
            style={{ "--tilt": `${card.tilt}deg` } as React.CSSProperties}
          >
            <h3 className="font-display text-xl font-bold tracking-tight">{card.title}</h3>
            <p className="mt-2 leading-relaxed text-ink-soft">{card.body}</p>
            {card.link && (
              <a
                href={card.link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-block font-semibold text-ember underline underline-offset-4"
              >
                {card.link.label} →
              </a>
            )}
          </li>
        ))}
      </ul>
      <p data-stay className="font-mono text-xs uppercase tracking-wider text-ink-soft">© 2026 Pinnly · Made in Bohol, PH</p>
    </div>
  );
}
