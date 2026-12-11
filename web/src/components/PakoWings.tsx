/** A raised wing, as Pako's flying wings are drawn in the portfolio. */
const WING = "M20.5 17.5C17.5 9 14.5 3.5 11 1.2c1.2 5 4.2 11 8.3 17Z";

/**
 * Pako's wings in flight, as in the portfolio: a faint blur of the wing's
 * sweep and two fast-beating wings. Put it behind a <Pako /> inside an
 * element that gets the "is-flying" class while he flies.
 */
export function PakoWings() {
  return (
    <div className="pako-wings" aria-hidden>
      <svg viewBox="0 0 40 40" fill="currentColor">
        <path className="pako-blur" d="M20.5 17.5C14 13 9 6 9.5 1.5 15 4 19.5 10 21.5 17Z" />
      </svg>
      <svg viewBox="0 0 40 40" fill="currentColor" className="pako-beat pako-beat-a">
        <path d={WING} />
      </svg>
      <svg viewBox="0 0 40 40" fill="currentColor" className="pako-beat pako-beat-b">
        <path d={WING} />
      </svg>
    </div>
  );
}
