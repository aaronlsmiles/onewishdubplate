/**
 * The plain-words layer for the replay page: the second voice, told to a bright 12-year-old (or an older reader who isn't a
 * specialist). Additive: it never edits or replaces the page's own copy. The method is the hub's docs/plain-words.md; the words
 * are docs/plain-words-copy.md, set here exactly as written. test/plainwords.test.ts runs the checks on this file: every
 * digit from the data, field terms only inside quotes, a reading level a 12-year-old manages.
 */
export const UI = {
  label: 'In plain words',
  follow: 'New to this? Read it in plain words',
  hide: 'Hide plain words',
  /** The top-bar switch that brings the layer back. */
  switch: 'Plain words',
  next: 'Next',
  story: 'The story',
} as const;

export interface Chapter {
  /** The chapter's name, as the band's title and the story map list it. */
  title: string;
  band: readonly string[];
}

export const CHAPTERS: readonly Chapter[] = [
  {
    title: 'What a wish is',
    band: [
      'I built a machine that grants wishes inside a picture.',
      'You type a wish. A helper reads it. The helper is an AI model that has to follow four rules. It writes two short films that start from the same drawing. The first film shows your wish coming true. The second shows the same wish, and then what it cost.',
      'I made 10 wishes, one after another. Each one starts from the picture the last one left behind. One more sits on its own row, marked Room: a wish made in the room that I chose to keep.',
      'Tap any small picture to see its two films. The one marked "If it were free" is the wish for free. The one marked "What it cost" is the bill.',
    ],
  },
  {
    title: 'What the price is',
    band: [
      'Nothing here is free. The helper has to find the price in your own words, or in a wish already made. Ask for a river and say the buildings will pay, and the bill says the buildings fall into the river. The video model broke up the trains instead.',
      'Some prices are paid once. Others stay on the bill, and they are paid again at every wish after. The page calls these "standing".',
      'Look at the ink lines that run past the small pictures. Each line is a price that is still being paid. The more lines run past a picture, the more that world still owes. By the last wish on the main line, six prices are still on the bill. Added up, they have been paid 17 times.',
      'That is why the rain is still on the bill in later wishes. On the main line, nobody has wished it away.',
      "The films come from a video model, and it makes mistakes. Sometimes it paints in things nobody asked for. In 1 wish out of 10, I couldn't tell the price from the wish.",
    ],
  },
  {
    title: 'What a fork is',
    band: [
      'Think of the world as a pile of wishes that all agree. A wish that fits goes on the pile and stays.',
      "Some wishes can't be true next to one already on the pile. Ask for a river, then ask for the river to run dry. Both can't be true at once. So the machine starts a second pile where the new wish is true.",
      'You still get your wish. But the new pile opens owing everything the first pile owed up to then. The price your new wish undid stops there.',
      'Look for the wishes that branch off the main line. Each branch is a second pile. A line that ends in a small tick is a price that stopped.',
      'One row is different. The Room row holds wishes made in the room that I chose to keep. It starts from my last wish and undoes nothing.',
    ],
  },
] as const;

/** One note before the thing it explains. */
export const NOTES = {
  bill: [
    'This box is the bill for the picture you picked. "Wishes" counts the wishes so far on this row. "Standing" counts the prices still being paid. "Charge-wishes" counts how many times they have been paid, all added up. "Credits" is what the video maker charged me for the films, every try included.',
  ],
  scrub: ['The gold mark is the moment the price arrives. Drag the slider past it and watch the film marked "What it cost".'],
  fork: [
    "Here the river runs dry. That can't be true next to the river from the second wish, so a new branch starts. The river's price stops here.",
  ],
  /** The room only: placed above the wishbox's form, so it is not on the replay page. */
  wish: [
    "Here you can make a wish of your own. The witness is the helper from the start: it reads your wish and finds its price. Then you choose. Take it, and two short films are made. Leave it, and nothing is made, but it still counts as one of your wishes today.",
  ],
} as const;

export type NoteId = keyof typeof NOTES;

/** The blue pencil's outline, one path for the invite, the band and every note (the same as studionephele.com's and the explorer's). */
export const PENCIL_PATH = 'M2.5 13.5 3.4 10 11 2.4a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L6 12.6ZM9.6 3.8l2.6 2.6M3.4 10l2.6 2.6';

/** The grease-pencil loop drawn around the chapter you are on, and around the first fork's wish on the tab (the explorer's, in 100 x 32). */
export const RING_PATH = 'M58 3.2C30 1.6 4.5 6 3.2 15.4 2 25.6 26 29.6 52 29 80 28.4 97.4 23.4 96.8 14.6 96.2 5.8 74 1.8 41 4.6';
