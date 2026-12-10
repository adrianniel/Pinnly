/**
 * Pako, the ink hummingbird guide from the portfolio pinboard, perched and
 * facing right. A still version of the portfolio's animated bird.
 */
export function Pako({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={className}
      fill="currentColor"
      role="img"
      aria-label="Pako the hummingbird"
    >
      <g className="pako-legs" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" fill="none">
        <path d="M17 27.5v3.5M15.8 31h2.6" />
        <path d="M19.8 27v4M18.8 31h2.6" />
      </g>
      <path d="M12.5 25.5 6.2 33.6l2.3.3 2-2.6-.6 3.9 2.4-.7 2.5-6.6Z" />
      <path d="M22.6 14.6c3.6 2.4 3.3 8.8-1.2 12.1-3 2.2-7 2.6-9.6 1.3 1.4-4.6 5.2-11.6 10.8-13.4Z" />
      <path className="pako-wing" d="M21.4 17.2c-3.6 3.4-8.4 9-12.2 13.6 4.6-2.4 9.4-6.4 13-11.2Z" />
      <g className="pako-head">
        <circle cx="24.6" cy="12.6" r="4.3" />
        <path d="M28.2 11.3 39.4 9.6v.7l-11 3.1Z" />
        <circle className="fill-cream" cx="25.9" cy="11.6" r="0.8" />
      </g>
    </svg>
  );
}
