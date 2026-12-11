/**
 * Pako's profile photo: a close-up with his head cocked, one eye winking and
 * his tongue out. Drawn from the same shapes as <Pako />, at 3× in a square.
 */
export function PakoProfile({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="Pako winking with his tongue out">
      <defs>
        <radialGradient id="pako-profile-bg" cx="62%" cy="34%" r="75%">
          <stop offset="0" stopColor="#f8e7ae" />
          <stop offset="1" stopColor="#e7b85c" />
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill="url(#pako-profile-bg)" />
      {/* Sun rays behind him, for a bit of drama. */}
      <g fill="#fff" opacity="0.22">
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => (
          <path key={a} d="M60 34 63 -40 57 -40Z" transform={`rotate(${a} 60 34)`} />
        ))}
      </g>

      <g transform="translate(-21 4) scale(3)" className="text-ink" fill="currentColor">
        <path d="M12.5 25.5 6.2 33.6l2.3.3 2-2.6-.6 3.9 2.4-.7 2.5-6.6Z" />
        <path d="M22.6 14.6c3.6 2.4 3.3 8.8-1.2 12.1-3 2.2-7 2.6-9.6 1.3 1.4-4.6 5.2-11.6 10.8-13.4Z" />
        <path d="M21.4 17.2c-3.6 3.4-8.4 9-12.2 13.6 4.6-2.4 9.4-6.4 13-11.2Z" />
        {/* The head, cocked up and back with a grin. */}
        <g transform="rotate(-14 23 15.5)">
          <circle cx="24.6" cy="12.6" r="4.3" />
          {/* Tongue first, so the beak sits over its root. */}
          <path
            d="M29.4 12.9c1.6.6 2.6 1.6 2.9 2.9.2 1-.6 1.6-1.4 1.1-.6-.4-.6-1.3-1-2.1-.3-.6-.8-1-1.3-1.3Z"
            fill="#e7798a"
          />
          <path d="M28.2 11.3 39.4 9.6v.7l-11 3.1Z" />
          {/* The wink. */}
          <path
            d="M24.6 11.9c.6-.9 1.7-1 2.4-.2"
            fill="none"
            stroke="var(--color-cream)"
            strokeWidth="0.55"
            strokeLinecap="round"
          />
          {/* A cheeky blush. */}
          <circle cx="26" cy="14.3" r="1" fill="#e7798a" opacity="0.55" />
        </g>
      </g>

      {/* A little sparkle by the wink. */}
      <path
        d="M78 14l1.3 3.4 3.4 1.3-3.4 1.3L78 23.4l-1.3-3.4-3.4-1.3 3.4-1.3Z"
        fill="#fff"
        opacity="0.9"
      />
    </svg>
  );
}
