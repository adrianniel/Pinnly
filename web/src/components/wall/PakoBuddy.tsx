"use client";

import { useEffect, useRef, useState } from "react";
import { Pako } from "../Pako";
import { PakoWings } from "../PakoWings";
import { ANNOYED, INTRODUCTIONS, pick } from "../pakoLines";
import { TRAVEL } from "./travel";

/*
 * Pako, keeping you company on every wall: yours and everyone else's. He
 * perches on top of the zoom controls. Off to another wall, he flies off with
 * the one going; on the next, he flies in and lands. While the menu is open he
 * flies up out of the way (the menu marks <html> with .menu-open), so he
 * doesn't distract. Tap him and he says something.
 */

export function PakoBuddy() {
  const [phase, setPhase] = useState<"arriving" | "perched" | "leaving">("arriving");
  const [line, setLine] = useState<string | null>(null);
  const taps = useRef(0);
  const timer = useRef(0);

  useEffect(() => {
    const land = window.setTimeout(() => setPhase("perched"), 900);
    const leave = () => setPhase("leaving");
    window.addEventListener(TRAVEL, leave);
    return () => {
      clearTimeout(land);
      clearTimeout(timer.current);
      window.removeEventListener(TRAVEL, leave);
    };
  }, []);

  const say = () => {
    if (phase !== "perched") return;
    const n = taps.current++;
    setLine(n < INTRODUCTIONS.length ? INTRODUCTIONS[n] : pick(ANNOYED));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLine(null), 3200);
  };

  return (
    <div className={`pako-buddy is-${phase}`}>
      <p className={`pako-buddy-says ${line ? "is-on" : ""}`} aria-live="polite">
        {line}
      </p>
      <button type="button" className="pako-buddy-bird" aria-label="Pako, your guide" onClick={say}>
        <span className={`hero-pako-body ${phase === "perched" ? "" : "is-flying"}`}>
          <PakoWings />
          <Pako className="relative size-full text-ink" />
        </span>
      </button>
    </div>
  );
}
