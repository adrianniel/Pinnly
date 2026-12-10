import type { CSSProperties } from "react";
import { Pako } from "./Pako";

type PreviewNote = {
  message: string;
  author: string;
  color: "paper" | "butter" | "kraft" | "ink";
  tilt: number;
  /** Position inside the preview, in percent, from the given side. */
  side: "left" | "right";
  x: number;
  y: number;
};

// Sample notes for the landing page only; real walls load from the API later.
const NOTES: PreviewNote[] = [
  { message: "Proud of you, always. Keep building!", author: "Mama", color: "butter", tilt: -4, side: "left", x: 3, y: 6 },
  { message: "Best groupmate ever. Libre ko next time ha 😄", author: "Kyle", color: "paper", tilt: 3, side: "right", x: 3, y: 4 },
  { message: "Your portfolio inspired me to start mine.", author: "Anna", color: "kraft", tilt: 5, side: "left", x: 4, y: 60 },
  { message: "See you sa Bohol this summer!", author: "Jem", color: "ink", tilt: -3, side: "right", x: 3, y: 62 },
];

export function WallPreview() {
  return (
    <div
      className="board-surface relative aspect-[5/4] w-full overflow-hidden rounded-2xl border border-ink/10"
      aria-label="Example of a Pinnly wall"
      role="img"
    >
      {/* The owner's pinned photo in the middle, with Pako perched on top. */}
      <div className="pinned-photo z-10 left-1/2 top-1/2 w-[34%] -translate-x-1/2 -translate-y-1/2">
        <div className="flex aspect-square items-center justify-center bg-ink/90 font-display text-5xl font-bold text-cream">
          N
        </div>
        <p className="absolute bottom-2 left-0 right-0 text-center font-mono text-[0.6rem] uppercase tracking-wider text-ink-soft">
          pinnly.app/@niel
        </p>
        <Pako className="pako-bob absolute -top-9 left-2 size-11 text-ink" />
      </div>

      {NOTES.map((note) => (
        <div
          key={note.author}
          aria-hidden
          className={`note note-${note.color} hidden sm:block`}
          style={
            {
              "--tilt": `${note.tilt}deg`,
              [note.side]: `${note.x}%`,
              width: "31%",
              top: `${note.y}%`,
            } as CSSProperties
          }
        >
          <p className="text-sm leading-snug">{note.message}</p>
          <p className="note-meta">— {note.author}</p>
        </div>
      ))}
    </div>
  );
}
