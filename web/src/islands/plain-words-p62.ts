// The line art test's plain-words layer: its words (src/content/p62.ts) and where each note goes. The layer itself is islands/plain-words-core.ts.
import { P62_CHAPTERS, P62_NOTES, P62_UI, type P62NoteId } from '../content/p62';
import { startPlainWords, type Place } from './plain-words-core';

const before = (sel: string): Place | null => { const e = document.querySelector(sel); return e && { parent: e.parentElement!, before: e }; };
const visible = (sel: string): boolean => { const e = document.querySelector<HTMLElement>(sel); return !!e && getComputedStyle(e).display !== 'none'; };

const PLACE: Record<P62NoteId, () => Place | null> = {
  // The seed bar sticks, so the note goes above it and scrolls away with the section's head; on a phone the sticky row is the switch.
  seed: () => before(visible('.lat-bar') ? '.lat-bar' : '.lat-prow'),
  // Below 960 px the grid is the one-wish view, and its first frame is what the note is about.
  top: () => before(visible('.lat-scroll') ? '.lat-scroll' : '.lat-phone'),
  verdict: () => before('[data-verdict-first]'),
  blue: () => before('[data-blue-figure]'),
};

startPlainWords({ ui: P62_UI, chapters: P62_CHAPTERS, notes: P62_NOTES, place: PLACE, watch: [matchMedia('(min-width: 960px)')] });
