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
  /** Centre on the wall on phones, where the wall shows at 1Ã—. */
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
    wide: [-215, -95],
    narrow: [-88, -215],
    pako: "Mama's proud. Me too, a little.",
  },
  {
    message: "Best groupmate ever. Libre ko next time ha ðŸ˜„",
    author: "Kyle",
    color: "paper",
    tilt: 3,
    wide: [225, -105],
    narrow: [90, -220],
    pako: "He owes you food. I'm a witness.",
  },
  {
    message: "Your portfolio inspired me to start mine.",
    author: "Anna",
    color: "kraft",
    tilt: 5,
    wide: [-385, 40],
    narrow: [-86, 248],
    pako: "Inspiring people again, huh?",
  },
  {
    message: "See you sa Bohol this summer!",
    author: "Jem",
    color: "ink",
    tilt: -3,
    wide: [390, 30],
    narrow: [92, 254],
    pako: "Bohol? Pack me. I'm small.",
  },
  {
    message: "Thank you for helping me debug at 2AM. Legend.",
    author: "Paolo",
    color: "paper",
    tilt: -2,
    wide: [-225, 235],
    narrow: [-90, 390],
    pako: "2AM?! Go to sleep, legend.",
  },
  {
    message: "Kanus-a ka mo-uli? Miss na ka namo.",
    author: "Lola",
    color: "butter",
    tilt: 4,
    wide: [235, 240],
    narrow: [92, 396],
    pako: "Lola misses you. Call her!",
  },
  {
    message: "The hummingbird is so cute ðŸ¦",
    author: "Bea",
    color: "kraft",
    tilt: -5,
    wide: [-405, -150],
    narrow: [-300, -40],
    pako: "Finally, someone said it.",
  },
  {
    message: "Congrats on shipping your app!",
    author: "Sir Mark",
    color: "ink",
    tilt: 2,
    wide: [410, -160],
    narrow: [300, -30],
    pako: "Shipped! I helped. Kinda.",
  },
  {
    message: "Pin me back, I have a wall too!",
    author: "Rhea",
    color: "paper",
    tilt: 3,
    wide: [-430, 215],
    narrow: [-300, 220],
    pako: "Pin her back. Manners!",
  },
  {
    message: "Coffee soon? â˜•",
    author: "Ivan",
    color: "butter",
    tilt: -3,
    wide: [445, 205],
    narrow: [300, 230],
    pako: "Say yes. Bring me nectar.",
  },
  {
    message: "Happy birthday!! ðŸŽ‰",
    author: "Tita Joy",
    color: "kraft",
    tilt: 4,
    wide: [0, 252],
    narrow: [-90, 600],
    pako: "Cake? Where's the cake?",
  },
  {
    message: "Salamat sa tanan, bai.",
    author: "Carlo",
    color: "ink",
    tilt: -4,
    wide: [0, -380],
    narrow: [90, 600],
    pako: "Bai says thanks. Aww.",
  },
];

/** What Pako says when he lands on his own photo. */
export const PHOTO_LINES = [
  "Welcome to your wall!",
  "Yes, that's me. Gorgeous.",
  "My best angle, obviously.",
  "Don't stare too long. ðŸ˜",
];
