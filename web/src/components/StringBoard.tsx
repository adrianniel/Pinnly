"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

type Point = { x: number; y: number };
type Geo = { path: string; pins: Point[] } | null;

/**
 * A row of cards tied pin to pin with a string, like a planning board. The
 * children are one list (ul or ol) of cards; `tilts` are their turns in
 * degrees and `pinY` how far below a card's top its pin sits. When the board
 * comes into view the pins press in one by one and the string draws across.
 * The board gets "is-shown" then, for anything else that should arrive.
 */
export function StringBoard({
  tilts,
  pinY,
  className = "",
  children,
}: {
  tilts: number[];
  pinY: number;
  className?: string;
  children: ReactNode;
}) {
  const boardRef = useRef<HTMLDivElement>(null);
  const stringRef = useRef<SVGPathElement>(null);
  const [geo, setGeo] = useState<Geo>(null);
  const [shown, setShown] = useState(false);
  const head = `pin-head-${useId().replace(/:/g, "")}`;
  const tiltKey = tilts.join(",");

  // Tie the string through the pins, sagging a little between each pair.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const turns = tiltKey.split(",").map(Number);
    const measure = () => {
      // From layout, not the screen: the cards may be mid-animation. Each pin
      // is pinY below its card's top, turned with the card's tilt.
      const list = board.querySelector<HTMLElement>(":scope > ul, :scope > ol");
      if (!list) return;
      const pins = [...list.querySelectorAll<HTMLElement>(":scope > li")].map((li, i) => {
        const cx = list.offsetLeft + li.offsetLeft + li.offsetWidth / 2;
        const cy = list.offsetTop + li.offsetTop + li.offsetHeight / 2;
        const v = pinY - li.offsetHeight / 2;
        const t = ((turns[i] ?? 0) * Math.PI) / 180;
        return { x: cx - v * Math.sin(t), y: cy + v * Math.cos(t) };
      });
      if (pins.length < 2) return;

      // Stacked, a string would run over the cards' text, so they are only pinned.
      if (Math.abs(pins[1].x - pins[0].x) < 40) {
        setGeo({ path: "", pins });
        return;
      }

      let d = `M${pins[0].x} ${pins[0].y}`;
      for (let i = 1; i < pins.length; i++) {
        const a = pins[i - 1];
        const z = pins[i];
        const sag = Math.max(14, Math.abs(z.x - a.x) * 0.16);
        d += ` Q${(a.x + z.x) / 2} ${(a.y + z.y) / 2 + sag} ${z.x} ${z.y}`;
      }
      setGeo({ path: d, pins });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(board);
    return () => ro.disconnect();
  }, [tiltKey, pinY]);

  // Pin everything up the first time the board comes into view.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(board);
    return () => io.disconnect();
  }, []);

  // The string draws itself in once its length is known.
  useEffect(() => {
    const s = stringRef.current;
    if (!s || !geo) return;
    s.style.setProperty("--len", String(Math.ceil(s.getTotalLength())));
  }, [geo]);

  return (
    <div ref={boardRef} className={`string-board ${className} ${shown ? "is-shown" : ""}`}>
      <svg className="steps-string" aria-hidden>
        <defs>
          <radialGradient id={head} cx="35%" cy="30%" r="70%">
            <stop offset="0" stopColor="#e98a5c" />
            <stop offset="0.55" stopColor="var(--color-ember)" />
            <stop offset="1" stopColor="#6e2a0e" />
          </radialGradient>
        </defs>
        {geo?.path && <path ref={stringRef} className="steps-thread" d={geo.path} />}
        {/* The pin heads sit over the string, holding it down. */}
        {geo?.pins.map((p, i) => (
          <circle
            key={i}
            className="steps-pinhead"
            cx={p.x}
            cy={p.y}
            r="7"
            fill={`url(#${head})`}
            style={{ "--i": i } as CSSProperties}
          />
        ))}
      </svg>
      {children}
    </div>
  );
}
