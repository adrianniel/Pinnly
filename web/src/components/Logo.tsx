/**
 * The Pinnly wordmark. The "P" is Pako: the real Bricolage P, with a pointed
 * beak off the bowl that lies over the top of the "i" (a gap of background
 * around it keeps its shape clear) and a tail swept off the foot of the stem.
 * Everything is in em, so it scales with the font size. Set --logo-gap to the
 * colour behind the logo if it is not cream-deep.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Pinnly"
      className={`inline-flex items-baseline font-display font-bold leading-none tracking-tight ${className}`}
    >
      <span className="relative inline-block" data-part="p" aria-hidden>
        {/* The P sits above the beak, so the beak's border only shows over the i. */}
        <span className="relative z-[2]">P</span>
        {/* beak */}
        <svg
          viewBox="0 0 40 18"
          className="absolute left-[0.48em] top-[0.305em] z-[1] h-[0.144em] w-[0.32em] overflow-visible"
        >
          <path
            d="M0 0 40 16.5 39.4 17.6 0 12Z"
            fill="currentColor"
            stroke="var(--logo-gap, var(--color-cream-deep))"
            strokeWidth="7"
            strokeLinejoin="round"
            paintOrder="stroke"
          />
        </svg>
        {/* tail: starts inside the stem (hidden under the P), so there is no seam */}
        <svg
          viewBox="-14 0 44 40"
          fill="currentColor"
          className="absolute left-[-0.0836em] top-[0.789em] z-[1] h-[0.2724em] w-[0.2996em]"
        >
          <path d="M9 0H30V6C29 18 20 26 8 31-1 34.5-7 36.5-14 39-8 34-4 30-2 26.5-7 27.5-11 27-14 25.5-4 21 6 13 9 0Z" />
        </svg>
      </span>
      <span data-part="rest" aria-hidden>
        innly
      </span>
    </span>
  );
}
