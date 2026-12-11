/*
 * The sample wall on the landing page: notes friends left for "you", and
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
    message: "Proud of you, always. Keep building!",
    author: "Mama",
    color: "butter",
    tilt: -4,
    wide: [-330, -70],
    narrow: [-88, -238],
    pako: "Mama's proud. Me too, a little.",
  },
  {
    message: "Best groupmate ever. Libre ko next time ha 😄",
    author: "Kyle",
    color: "paper",
    tilt: 3,
    wide: [335, -80],
    narrow: [90, -244],
    pako: "He owes you food. I'm a witness.",
  },
  {
    message: "Your portfolio inspired me to start mine.",
    author: "Anna",
    color: "kraft",
    tilt: 5,
    wide: [-410, 175],
    narrow: [-86, 262],
    pako: "Inspiring people again, huh?",
  },
  {
    message: "See you sa Bohol this summer!",
    author: "Jem",
    color: "ink",
    tilt: -3,
    wide: [420, 170],
    narrow: [92, 270],
    pako: "Bohol? Pack me. I'm small.",
  },
  {
    message: "Thank you for helping me debug at 2AM. Legend.",
    author: "Paolo",
    color: "paper",
    tilt: -2,
    wide: [-560, 40],
    narrow: [-300, -40],
    pako: "2AM?! Go to sleep, legend.",
  },
  {
    message: "Kanus-a ka mo-uli? Miss na ka namo.",
    author: "Lola",
    color: "butter",
    tilt: 4,
    wide: [565, 30],
    narrow: [300, -30],
    pako: "Lola misses you. Call her!",
  },
  {
    message: "The hummingbird is so cute 🐦",
    author: "Bea",
    color: "kraft",
    tilt: -5,
    wide: [-540, -250],
    narrow: [-300, 220],
    pako: "Finally, someone said it.",
  },
  {
    message: "Congrats on shipping your app!",
    author: "Sir Mark",
    color: "ink",
    tilt: 2,
    wide: [550, -260],
    narrow: [300, 230],
    pako: "Shipped! I helped. Kinda.",
  },
  {
    message: "Pin me back, I have a wall too!",
    author: "Rhea",
    color: "paper",
    tilt: 3,
    wide: [-560, 320],
    narrow: [-90, 480],
    pako: "Pin her back. Manners!",
  },
  {
    message: "Coffee soon? ☕",
    author: "Ivan",
    color: "butter",
    tilt: -3,
    wide: [575, 320],
    narrow: [92, 490],
    pako: "Say yes. Bring me nectar.",
  },
  {
    message: "Happy birthday!! 🎉",
    author: "Tita Joy",
    color: "kraft",
    tilt: 4,
    wide: [-200, -360],
    narrow: [-90, -470],
    pako: "Cake? Where's the cake?",
  },
  {
    message: "Salamat sa tanan, bai.",
    author: "Carlo",
    color: "ink",
    tilt: -4,
    wide: [210, 380],
    narrow: [90, -480],
    pako: "Bai says thanks. Aww.",
  },
];

/** What Pako says when he lands on his own photo. */
export const PHOTO_LINES = [
  "Welcome to your wall!",
  "Yes, that's me. Gorgeous.",
  "My best angle, obviously.",
  "Don't stare too long. 😏",
];
