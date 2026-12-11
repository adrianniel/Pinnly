/*
 * What Pako says when people mess with him, as on the portfolio pinboard.
 * Tapping him: the first few are a polite introduction; keep going and he
 * gets more and more dramatic about it. He calms down after a while.
 * Picking him up: he is not having it.
 */

export const INTRODUCTIONS = [
  "Hi! I'm Pako. I look after the walls around here.",
  "Every note on this wall was pinned by someone who knows me.",
  "My wings beat about 50 times a second. Show-off, I know.",
  "Psst. The orange button gets you a wall like mine.",
];

export const ANNOYED = [
  "Ouch! That hurts!",
  "Hey! Personal space, please.",
  "I know I'm cute, but please don't touch me.",
  "Excuse me?! I have feathers, you know.",
  "Okay, I felt that one.",
];

export const FURIOUS = [
  "That's it. I'm pinning a complaint about you.",
  "I am a professional. Professionals do not get poked.",
  "Do you click everything you see? Don't answer that.",
  "Fine. FINE. Poke me all you want. See if I care. (I care.)",
];

export const GRABBED = [
  "HEY! Put me down!",
  "Don't touch me! I'm giving a tour here!",
  "Unhand me, human!",
  "This is bird-napping!",
];

export const STRUGGLE = [
  "Let go! LET GO!",
  "I'm calling my lawyer. He's a pelican.",
  "Do you know who I am?!",
  "Help! Somebody pin a note about this!",
  "I bite! Well… I peck.",
  "My feathers! You're crushing my feathers!",
  "*peck!*",
];

export const RELEASED = [
  "Hmph. Rude.",
  "Finally! I'm telling everyone about this.",
  "Never do that again. …Okay, maybe once.",
  "I'm fine. I'm FINE.",
];

export const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
