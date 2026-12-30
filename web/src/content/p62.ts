/**
 * The words of the line art test page (docs/p62-page-copy.md), set exactly as written there. Two kinds:
 *  - record text, which is cut from p62/FINDINGS.md by scripts/build-p62.mjs into src/data/p62.json and printed from there (test/p62.test.ts holds each piece to the file);
 *  - plain text (the layer and "What we learned"), written to the hub's docs/plain-words.md; every number in it occurs in FINDINGS and the layer's reading checks apply.
 */
import type { Chapter } from './plainwords';

export const HEAD = {
  title: 'Does Line Art Hide Less? · One Wish Dubplate',
  description: 'Ten wishes, five first frames, two seeds: a registered test of whether a line drawing shows more unasked changes than a painted or a photographic picture.',
  navLabel: 'Line art test',
} as const;

export const TITLE = {
  h1: 'Does Line Art Hide Less?',
  invite: 'New to this? Read it in plain words',
  seed: 'Seed',
  learned: 'What we learned ↓',
} as const;

export type LookId = 'L' | 'Hd' | 'Hp' | 'C' | 'N' | 'P02';

export interface Look { id: LookId; name: string; first: string; phone: string }

export const LOOKS: readonly Look[] = [
  { id: 'L', name: 'Line art', first: 'The line drawing P02 uses', phone: 'Line art' },
  { id: 'Hd', name: 'Painted', first: 'The same yard in a painted look, black and white', phone: 'Painted' },
  { id: 'Hp', name: 'Photographic', first: 'The same yard in a photographic look, black and white', phone: 'Photo' },
  { id: 'C', name: 'Guides', first: 'The drawing over 85 pale blue construction strokes', phone: 'Guides' },
  { id: 'N', name: 'Scrambled', first: 'The drawing over the same 85 strokes, scrambled', phone: 'Scrambled' },
  { id: 'P02', name: 'P02 as shipped', first: 'Chained, asked with the picture in view; not an arm', phone: 'P02' },
];

export const GRID = {
  h2: 'Ten wishes, five first frames',
  line: 'Each clip is the same wish, asked once in words, rendered by Runway\'s Gen-4.5 from a different first frame. The number is unasked things added or removed on inspection, the mean of two blind counters.',
  caption: 'Unasked added or removed things for each wish and first frame, at the chosen seed, with the totals under each column.',
  firstFrameRow: 'First frame',
  chained: 'chained',
  unasked: 'unasked',
  play: 'Play the row',
  stop: 'Stop',
  totalsSeed: 'Unasked, seed',
  totalsBoth: 'Both seeds',
  shippedTotal: 'over ten clips',
  replay: 'Open in the replay →',
  clipFailed: "The clip didn't load.",
  retry: 'Try again',
} as const;

export const VIEWER = {
  first: 'First frame',
  last: 'Last frame',
  opus: 'Claude Opus 5.5 counted',
  fable: 'Claude Fable 5.2 counted',
  none: 'Nothing added, removed or altered.',
  asked: 'asked',
  notAsked: 'not asked',
  whole: 'whole frame',
  close: 'Close',
  hint: 'Close (Esc) · ← → another look · ↑ ↓ another wish',
} as const;

export const PHONE = {
  label: 'One wish at a time',
  prev: 'Previous wish',
  next: 'Next wish',
  look: 'Look',
} as const;

export const SAID = {
  h2: 'What the test said',
  m2Summary: "At Claude's glance (M2)",
  h3Floor: 'The noise floor',
  h3Separable: 'The one separable comparison (description)',
} as const;

export const BLUE = {
  h2: 'The blue strokes',
  guides: 'Guides',
  scrambled: 'Scrambled',
  kept: 'kept',
  erased: 'erased',
  strip: 'Kept, clips of 20',
  detailAlt: 'enlarged detail of the same region of the last frame',
  detailCaption: 'The same corner of both last frames, at twice the size. The box on each last frame marks it.',
} as const;

export interface Learned { lead: string; body: string }

export const LEARNED = {
  h2: 'What we learned',
  items: [
    { lead: "The test couldn't tell the looks apart.", body: 'I asked whether a line drawing lets the video model slip in more changes nobody asked for than a painted or a photo-like picture does. With ten wishes, it didn\'t show. That isn\'t the same as "no difference". It means the test was too small to tell either way.' },
    { lead: 'One look swung a lot between rolls.', body: 'Every clip was made twice, with two "seeds". A seed is the model\'s roll of the dice: the same picture and the same words, rolled again. For the painted look, the two rolls differed by 10 unasked changes in all. Against the line drawing, the painted look had 9 more unasked changes at one roll and half a change more at the other.' },
    { lead: 'The guide lines stayed, and the jumbled ones went.', body: 'Under one drawing I put pale blue guide lines, the kind an artist sketches first. Under another, the same lines jumbled up. The model kept the real guides in nearly every clip. It wiped the jumbled ones away in 11 of 20.' },
    { lead: 'One surprise ran the other way.', body: 'At a quick look, the painted pictures showed more unasked changes than the line drawing. The test wasn\'t set up to judge that, so it is only a description.' },
    { lead: "Two rolls weren't enough.", body: 'The noise from the dice was bigger than the gaps I was looking for. Two rolls for each look couldn\'t see past it.' },
    { lead: 'The two counters agreed on totals more than on single clips.', body: 'Two Claude models counted every clip, each on its own. They gave the same count for the same clip 60 times in 100.' },
    { lead: 'A person saw fewer changes.', body: 'I counted 20 of the clips myself, without knowing which look was which. Leaving the blue strokes aside, I found 5 unasked changes where the two counters found 14. Twenty clips can\'t say who is right.' },
  ] as readonly Learned[],
  more: {
    film: 'Watch the film',
    filmHref: 'https://media.studionephele.com/onewishdubplate/p62/films/v2/film-16x9.mp4',
    thesis: 'Read the write-up',
    thesisHref: 'https://github.com/aaronlsmiles/onewishdubplate/blob/main/p62/THESIS.md',
  },
  figure: {
    caption: 'Unasked added or removed things, summed over the ten wishes, mean of the two counters.',
    gap: 'Largest gap between two compared looks',
  },
} as const;

export const FOOT = {
  frames: ['Start frames: Line art, Guides and Scrambled derive from StillDrawn est-line-2 (Aaron Smiles), ', 'CC BY 4.0', ', as does Painted, which was made on this machine. Photographic started from a Nano Banana 2.1 still made through Runway: published here and not licensed for reuse.'],
  tools: 'Clips made with Runway Gen-4.5; counts by Claude Opus 5.5 and Claude Fable 5.2.',
  licence: 'https://creativecommons.org/licenses/by/4.0/',
  findings: 'The findings',
  findingsHref: 'https://github.com/aaronlsmiles/onewishdubplate/blob/main/p62/FINDINGS.md',
  registration: 'The registration',
  registrationHref: 'https://github.com/aaronlsmiles/onewishdubplate/blob/p62-registered/p62/PREREGISTRATION.md',
  record: 'The record: doi:10.5281/zenodo.25781069',
  recordHref: 'https://doi.org/10.5281/zenodo.25781069',
  code: 'Code: MIT',
  lineArt: 'Line art test',
  codeHref: 'https://github.com/aaronlsmiles/onewishdubplate',
} as const;

// ---- The plain-words layer ----------------------------------------------------------------------------------------------------

export const P62_UI = {
  label: 'In plain words',
  follow: 'New to this? Read it in plain words',
  hide: 'Hide plain words',
  switch: 'Plain words',
  next: 'Next',
  story: 'The story',
} as const;

export const P62_CHAPTERS: readonly Chapter[] = [
  {
    title: 'What the test asks',
    band: [
      'In One Wish Dubplate, a video model drew each wish inside one ink drawing of a railway yard. It also slipped in changes nobody asked for.',
      'I wondered if a plain line drawing makes those slips easier to see than a richer picture.',
      'So I made the same yard five ways. Plain lines. Painted. Photo-like. Lines over pale blue guides. Lines over the same blue marks, jumbled. Then I asked for the same ten wishes from each one.',
      'Two Claude models counted what changed in every clip. They marked each change as asked for or not.',
    ],
  },
  {
    title: 'How to read the grid',
    band: [
      'Each row is one wish. Each column is one look. The top row shows the picture each look starts from.',
      'The number under a clip counts the changes nobody asked for. It is the average of the two counters, so it can end in .5.',
      'Tap a clip to open it. Dots on the frame show where the counters saw a change. A filled dot is a change nobody asked for.',
      "The last column is the film from One Wish Dubplate itself. It isn't part of the test. Those wishes were made one after another, so each starts where the last one ended.",
    ],
  },
  {
    title: 'Why it couldn\'t tell',
    band: [
      'Each clip was made twice, with two "seeds". Same picture, same words, a new roll of the dice.',
      'Flip the Seed switch above the grid from 1 to 2 and watch the totals. For the painted look, they drop from 15.5 to 5.5. At one roll it had 9 more than the line drawing. At the other, half a change more.',
      "So the test can't say which look hides more. Two rolls of each weren't enough.",
    ],
  },
];

export const P62_NOTES = {
  seed: ['This switch rolls the dice again. Same pictures, same words, a new seed. Watch the totals beside it move.'],
  top: ['These are the five starting pictures. Only this picture changes from column to column.'],
  verdict: ['This is the test\'s own judge, written down before any clip was made. "Does not meet" means it didn\'t show with ten wishes.'],
  blue: ['Pale blue lines are under both drawings. On the left they are real guides. On the right they are jumbled.'],
} as const;

export type P62NoteId = keyof typeof P62_NOTES;
