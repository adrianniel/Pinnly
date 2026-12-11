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
  /** Centre on the wall, (0, 0) being the photo's middle. Phones show
      the same wall, a part at a time. */
  wide: [number, number];
  /** Pako's comment when he lands on it. */
  pako: string;
};

export const NOTES: HeroNote[] = [
  {
    message: "You were always the kind one in the room. So proud of who you've become.",
    author: "Mama",
    color: "butter",
    tilt: -4,
    wide: [-188, -190],
    pako: "Mama's proud. Me too, a little.",
  },
  {
    message: "Best groupmate ever. You carry the team and still make everyone laugh 😄",
    author: "Jepoy",
    color: "paper",
    tilt: 3,
    wide: [188, -195],
    pako: "Carries the team AND funny? Unfair.",
  },
  {
    message: "You see the good in people before they see it themselves.",
    author: "Aster",
    color: "kraft",
    tilt: 5,
    wide: [-188, -22],
    pako: "Seeing the good first. That's a gift.",
  },
  {
    message: "The friend who remembers what you said, months later.",
    author: "Jeric",
    color: "ink",
    tilt: -3,
    wide: [188, -28],
    pako: "A good listener. Rare species.",
  },
  {
    message: "Patient, smart, and never makes you feel dumb for asking. Legend.",
    author: "Anton",
    color: "paper",
    tilt: -2,
    wide: [-188, 238],
    pako: "Legend status: confirmed.",
  },
  {
    message: "Malambing kaayo ka nga apo. Salamat sa imong kabuotan.",
    author: "Lola",
    color: "butter",
    tilt: 4,
    wide: [188, 235],
    pako: "Lola says you're sweet. Lolas are never wrong.",
  },
  {
    message: "Your laugh is honestly the best sound in the world.",
    author: "Riza",
    color: "kraft",
    tilt: -5,
    wide: [-352, -150],
    pako: "Second best. After my humming.",
  },
  {
    message: "One of the most hardworking students I ever had.",
    author: "Paul",
    color: "ink",
    tilt: 2,
    wide: [352, -155],
    pako: "Even your old teacher says so. Wow.",
  },
  {
    message: "You make people feel at home, wherever you are.",
    author: "Lea",
    color: "paper",
    tilt: 3,
    wide: [-352, 30],
    pako: "Wherever you are feels like home. Aww.",
  },
  {
    message: "Calm in every storm. Thanks for always showing up ☕",
    author: "Kervin",
    color: "butter",
    tilt: -3,
    wide: [352, 25],
    pako: "Calm AND always there? Superpower.",
  },
  {
    message: "Generous to a fault, and the best hugger 🤗",
    author: "Tita Joy",
    color: "butter",
    tilt: 4,
    wide: [-352, 210],
    pako: "Best hugger? I'm next in line.",
  },
  {
    message: "Usa ka sa pinakabuotan nga tawo nga akong nailhan, bai.",
    author: "Jhon Rey",
    color: "paper",
    tilt: -4,
    wide: [352, 212],
    pako: "One of the kindest he knows. Bai means it.",
  },
  {
    message: "Pogi ako, pero mas pogi ang puso mo. 😎",
    author: "Kim Pogi",
    color: "butter",
    tilt: -3,
    wide: [-514, -60],
    pako: "A handsome heart. Kim Pogi would know.",
  },
  {
    message: "You always know how to turn a bad day around.",
    author: "Lanz",
    color: "paper",
    tilt: 4,
    wide: [514, -66],
    pako: "A bad-day fixer. Rare talent.",
  },
  {
    message: "You make everyone feel seen, even the quiet ones.",
    author: "Arlyn",
    color: "ink",
    tilt: 3,
    wide: [-514, 142],
    pako: "The quiet ones notice you too.",
  },
  {
    message: "Proud of you. Keep building, keep shining.",
    author: "Niel",
    color: "kraft",
    tilt: -4,
    wide: [514, 136],
    pako: "Niel's my boss. He's usually right.",
  },
];

/** What Pako says when he lands on his own photo. */
export const PHOTO_LINES = [
  "Yes, that's me. Gorgeous.",
  "My best angle, obviously.",
  "Don't stare too long. 😏",
];
