/*
 * Pricing and About, each on its own far-off part of the wall. Placeholders
 * for now, so the nav has somewhere to travel to; they get designed next.
 */

export function PricingRegion() {
  return (
    <div className="region-stack">
      <h2 id="pricing-title" tabIndex={-1} data-spot="pricing-title" data-say="Pricing! The easy part." className="tape-label font-display text-3xl font-bold tracking-tight sm:text-4xl">
        Pricing
      </h2>
      <div className="region-card" data-spot="pricing-card" data-say="Free. Yes, really." style={{ "--tilt": "-1.5deg" } as React.CSSProperties}>
        <p className="font-display text-2xl font-bold tracking-tight">Free while we build it.</p>
        <p className="mt-2 leading-relaxed text-ink-soft">
          Open your wall and get as many notes as you like. Later, a plan will let you see who sent your anonymous notes.
        </p>
      </div>
    </div>
  );
}

export function AboutRegion() {
  return (
    <div className="region-stack">
      <h2 id="about-title" tabIndex={-1} data-spot="about-title" data-say="A little about us." className="tape-label font-display text-3xl font-bold tracking-tight sm:text-4xl">
        About
      </h2>
      <div className="region-card" data-spot="about-card" data-say="Made in Bohol, with love." style={{ "--tilt": "1.5deg" } as React.CSSProperties}>
        <p className="font-display text-2xl font-bold tracking-tight">A wall for the words people leave you.</p>
        <p className="mt-2 leading-relaxed text-ink-soft">
          Pinnly gives you one wall with your photo in the middle. Everyone who knows you can pin a note around it, with their name or anonymously, and say what kind of person you are.
        </p>
        <p className="mt-4 font-mono text-xs uppercase tracking-wider text-ink-soft">
          © 2026 Pinnly · Made in Bohol, PH
        </p>
      </div>
    </div>
  );
}
