// The replay's plain-words layer: its words (src/content/plainwords.ts), where each note goes on the replay and the room, and the pencil loop round the first
// fork's wish. The layer itself is islands/plain-words-core.ts.
import { CHAPTERS, NOTES, RING_PATH, UI, type NoteId } from '../content/plainwords';
import { selected } from './select';
import { startPlainWords, type Place } from './plain-words-core';

const SVG = 'http://www.w3.org/2000/svg';
const forkId = document.querySelector<HTMLElement>('[data-plain-invite]')?.dataset.fork ?? '';

/** From 1100 px the wish is two rows of two, and a note inside a card would make it taller than its neighbour. There the bill's and the scrubber's notes
 *  sit in a row of their own above the player and the bill, each over its card, and still before the thing they explain. Below 1100 they sit inside the card. */
const WIDE = matchMedia('(min-width: 1100px)');

const PLACE: Record<NoteId, () => Place | null> = {
  bill: () => {
    if (WIDE.matches) { const w = document.querySelector('.wish'); return w && { parent: w, before: w.firstElementChild }; }
    const h = document.querySelector('[data-bill] > h2'); return h && { parent: h.parentElement!, before: h.nextElementSibling };
  },
  scrub: () => {
    if (WIDE.matches) { const w = document.querySelector('.wish'); return w && { parent: w, before: w.firstElementChild }; }
    const t = document.querySelector('[data-player] .transport'); return t && { parent: t.parentElement!, before: t };
  },
  fork: () => { const h = document.querySelector('[data-tab] .tab-head'); return h && { parent: h.parentElement!, before: h.nextElementSibling }; },
  wish: () => { const h = document.querySelector('[data-wishbox] .wb-head'); return h && { parent: h.parentElement!, before: h.nextElementSibling }; },
};

/** A pencil loop round the first fork's wish on every tab variant, so the note's "here" has something to point at. When that wish is the selected one, the gold
 *  selection loop is already round it, so the pencil loop tightens to sit just inside the gold one (two ellipses, one in the other: they never cross). */
function fitRings() {
  if (!forkId) return;
  const pad = selected() === forkId ? 2 : 8;
  for (const p of document.querySelectorAll<SVGPathElement>('.pw-fork-ring')) {
    const f = p.previousElementSibling?.querySelector('rect.frame');
    if (!f) continue;
    const x = Number(f.getAttribute('x')) - pad, y = Number(f.getAttribute('y')) - pad, w = Number(f.getAttribute('width')) + 2 * pad + 1, h = Number(f.getAttribute('height')) + 2 * pad + 1;
    p.setAttribute('transform', `translate(${x} ${y}) scale(${w / 100} ${h / 32})`);
  }
}

function markFork() {
  if (!forkId) return;
  for (const g of document.querySelectorAll<SVGGElement>(`svg.tab-svg [data-node="${forkId}"]`)) {
    const p = document.createElementNS(SVG, 'path');
    for (const [k, v] of Object.entries({ class: 'pw-fork-ring', d: RING_PATH, 'aria-hidden': 'true', 'vector-effect': 'non-scaling-stroke' })) p.setAttribute(k, v);
    g.after(p);
  }
  fitRings();
}
document.addEventListener('owd:selected', fitRings);

startPlainWords({ ui: UI, chapters: CHAPTERS, notes: NOTES, place: PLACE, watch: [WIDE], onBuilt: markFork });
