/*
 * The sample wall on the landing page: what the people who know "you" wrote
 * about you (how they see you, what they love about you, their thanks), and
 * what Pako has to say about each one. Samples until real walls load.
 */

export type NoteColor = "paper" | "butter" | "kraft" | "ink";

export type HeroNote = {
  message: string;
  author: string;
  color: NoteColor;
  /** Degrees. */
  tilt: number;
  /** Centre on the wall, (0, 0) being the photo's middle: wide screens. */
  wide: [number, number];
  /** Centre on the wall on phones, where the wall shows at 1×. */
  narrow: [number, number];
  /** Pako's comment when he lands on it. */
  pako: string;
};

export const NOTES: HeroNote[] = [
  {
    message: "You were always the kind one in the room. So proud of who you've become.",
    author: "Mama",
    color: "butter",
    tilt: -4,
    wide: [-215, -95],
    narrow: [-88, -232],
    pako: "Mama's proud. Me too, a little.",
  },
  {
    message: "Best groupmate ever. You carry the team and still make everyone laugh 😄",
    author: "Kyle",
    color: "paper",
    tilt: 3,
    wide: [225, -105],
    narrow: [90, -236],
    pako: "Carries the team AND funny? Unfair.",
  },
  {
    message: "You see the good in people before they see it themselves.",
    author: "Anna",
    color: "kraft",
    tilt: 5,
    wide: [-385, 40],
    narrow: [-86, 248],
    pako: "See? Everyone notices.",
  },
  {
    message: "The friend who remembers what you said, months later.",
    author: "Jem",
    color: "ink",
    tilt: -3,
    wide: [390, 30],
    narrow: [92, 254],
    pako: "A good listener. Rare species.",
  },
  {
    message: "Patient, smart, and never makes you feel dumb for asking. Legend.",
    author: "Paolo",
    color: "paper",
    tilt: -2,
    wide: [-225, 235],
    narrow: [-90, 390],
    pako: "Legend status: confirmed.",
  },
  {
    message: "Malambing kaayo ka nga apo. Salamat sa imong kabuotan.",
    author: "Lola",
    color: "butter",
    tilt: 4,
    wide: [235, 240],
    narrow: [92, 396],
    pako: "Lola says you're sweet. Lolas are never wrong.",
  },
  {
    message: "Your laugh is honestly the best sound in the world.",
    author: "Bea",
    color: "kraft",
    tilt: -5,
    wide: [-405, -150],
    narrow: [-300, -40],
    pako: "Second best. After my humming.",
  },
  {
    message: "One of the most hardworking students I ever had.",
    author: "Sir Mark",
    color: "ink",
    tilt: 2,
    wide: [410, -160],
    narrow: [300, -30],
    pako: "Even your teacher says so. Wow.",
  },
  {
    message: "You make people feel at home, wherever you are.",
    author: "Rhea",
    color: "paper",
    tilt: 3,
    wide: [-430, 215],
    narrow: [-300, 220],
    pako: "Home is wherever you are. Aww.",
  },
  {
    message: "Calm in every storm. Thanks for always showing up ☕",
    author: "Ivan",
    color: "butter",
    tilt: -3,
    wide: [445, 205],
    narrow: [300, 230],
    pako: "Showing up is a superpower.",
  },
  {
    message: "Generous to a fault, and the best hugger 🤗",
    author: "Tita Joy",
    color: "kraft",
    tilt: 4,
    wide: [0, 252],
    narrow: [-90, 600],
    pako: "Best hugger? I'm next in line.",
  },
  {
    message: "Usa ka sa pinakabuotan nga tawo nga akong nailhan, bai.",
    author: "Carlo",
    color: "ink",
    tilt: -4,
    wide: [0, -380],
    narrow: [90, 600],
    pako: "Bai says you're one of the kindest.",
  },
];

/** What Pako says when he lands on his own photo. */
export const PHOTO_LINES = [
  "Welcome to your wall!",
  "Yes, that's me. Gorgeous.",
  "My best angle, obviously.",
  "Don't stare too long. 😏",
];
