// The plain-words layer: turns the chapter band and the pinned notes on and off (words: src/content/plainwords.ts; method: the hub's
// docs/plain-words.md). The invite and the top-bar switch are in the HTML, hidden; everything else is built here with textContent, so
// with the layer off nothing of it is in the DOM. ?plain=1 or ?plain=0 wins, then the remembered choice (lib/plain.ts).
import { CHAPTERS, NOTES, PENCIL_PATH, RING_PATH, UI, type NoteId } from '../content/plainwords';
import { originOfClick, scrollBehaviorFor, type Origin } from '../lib/scroll';
import { selected } from './select';
import { PLAIN_KEY, carryHref, resolvePlain, withoutPlain } from '../lib/plain';

const SVG = 'http://www.w3.org/2000/svg';
const root = document.documentElement;

const invite = document.querySelector<HTMLElement>('[data-plain-invite]');
const followBtn = document.querySelector<HTMLButtonElement>('[data-plain-follow]');
const switchBtn = document.querySelector<HTMLButtonElement>('[data-plain-switch]');
const forkId = invite?.dataset.fork ?? '';

function read(): string | null {
  try { return localStorage.getItem(PLAIN_KEY); } catch { return null; } // storage may be blocked: the choice then lasts for this visit
}
function store(v: 'on' | 'off') {
  try { localStorage.setItem(PLAIN_KEY, v); } catch { /* blocked */ }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** The blue pencil that signs the voice. */
function pencil(): SVGSVGElement {
  const s = svg('svg', { class: 'pw-mark', viewBox: '0 0 16 16', width: '16', height: '16', 'aria-hidden': 'true', focusable: 'false' });
  s.append(svg('path', { d: PENCIL_PATH, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  return s;
}

/** The grease-pencil loop, drawn in blue pencil around the chapter you are on. */
function ring(): SVGSVGElement {
  const s = svg('svg', { class: 'pw-ring', viewBox: '0 0 100 32', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
  s.append(svg('path', { d: RING_PATH, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
  return s;
}

function text(paras: readonly string[]): HTMLElement {
  const t = el('div', 'pw-text');
  for (const para of paras) t.append(el('p', '', para));
  return t;
}

// ---- The band ------------------------------------------------------------------------------------------------------------------

interface Band {
  el: HTMLElement;
  show(i: number): void;
}

function buildBand(onHide: () => void, onTurn: (i: number, origin: Origin) => void): Band {
  const band = el('section', 'pw-band');
  band.setAttribute('role', 'region');
  band.setAttribute('aria-labelledby', 'pw-band-label');
  band.tabIndex = -1;
  band.dataset.plainBand = '';

  const head = el('div', 'pw-head');
  const pos = el('p', 'pw-pos');
  pos.id = 'pw-band-label';
  const title = el('h2', 'pw-title');
  head.append(pos, title);

  const body = el('div', 'pw-body');
  const foot = el('p', 'pw-foot');
  const nextBtn = el('button', 'pw-next');
  nextBtn.type = 'button';
  nextBtn.dataset.plainNext = '';
  const hideBtn = el('button', 'pw-quiet', UI.hide);
  hideBtn.type = 'button';
  hideBtn.dataset.plainHide = '';
  foot.append(nextBtn, hideBtn);

  const map = el('nav', 'pw-map');
  map.setAttribute('aria-label', `${UI.label}: ${UI.story.toLowerCase()}`);
  const list = el('ol', '');
  const links = CHAPTERS.map((c, i) => {
    const li = el('li', '');
    const b = el('button', 'pw-stop');
    b.type = 'button';
    b.append(el('span', 'pw-n', String(i + 1)), document.createTextNode(c.title));
    b.addEventListener('click', (e) => onTurn(i, originOfClick(e)));
    li.append(b);
    list.append(li);
    return b;
  });
  map.append(list);

  band.append(head, body, foot, map);
  hideBtn.addEventListener('click', onHide);
  let current = 0;
  nextBtn.addEventListener('click', (e) => onTurn(current + 1, originOfClick(e)));

  return {
    el: band,
    show(i) {
      current = i;
      const c = CHAPTERS[i]!;
      pos.replaceChildren(pencil(), document.createTextNode(`${UI.label} · ${i + 1} of ${CHAPTERS.length}`));
      title.textContent = c.title;
      body.replaceChildren(text(c.band));
      const next = CHAPTERS[i + 1];
      nextBtn.hidden = !next;
      if (next) {
        const arrow = el('span', '', '→');
        arrow.setAttribute('aria-hidden', 'true');
        nextBtn.replaceChildren(document.createTextNode(`${UI.next}: ${next.title} `), arrow);
      }
      links.forEach((b, k) => {
        b.querySelector('.pw-ring')?.remove();
        if (k === i) { b.setAttribute('aria-current', 'step'); b.append(ring()); } else b.removeAttribute('aria-current');
      });
    },
  };
}

// ---- The notes -----------------------------------------------------------------------------------------------------------------

function note(id: NoteId): HTMLElement {
  const n = el('div', 'pw-note');
  n.setAttribute('role', 'note');
  n.dataset.note = id;
  const t = text(NOTES[id]);
  t.prepend(el('span', 'sr-only', `${UI.label}: `));
  n.append(pencil(), t);
  return n;
}

/** From 1100 px the wish is two rows of two, and a note inside a card would make it taller than its neighbour. There the bill's and the scrubber's notes
 *  sit in a row of their own above the player and the bill, each over its card, and still before the thing they explain. Below 1100 they sit inside the card. */
const WIDE = matchMedia('(min-width: 1100px)');

/** Where each note goes: before the thing it explains, so it is read first. */
const PLACE: Record<NoteId, () => { parent: Element; before: Element | null } | null> = {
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

function placeNotes() {
  document.querySelectorAll('.pw-note').forEach((e) => e.remove());
  for (const id of Object.keys(NOTES) as NoteId[]) {
    const at = PLACE[id]();
    if (at) at.parent.insertBefore(note(id), at.before);
  }
}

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
    g.after(svg('path', { class: 'pw-fork-ring', d: RING_PATH, 'aria-hidden': 'true', 'vector-effect': 'non-scaling-stroke' }));
  }
  fitRings();
}
document.addEventListener('owd:selected', fitRings);

// ---- On and off ----------------------------------------------------------------------------------------------------------------

let band: Band | null = null;

function clear() {
  band?.el.remove();
  band = null;
  document.querySelectorAll('.pw-note, .pw-fork-ring').forEach((e) => e.remove());
}

/** A reader's own click settles it: drop ?plain= from the address, so a reload keeps what they chose. */
function dropParam() {
  try {
    const to = withoutPlain(location.href);
    if (to) history.replaceState(null, '', to);
  } catch { /* leave the address alone */ }
}

/** The sites share no storage, so with the layer on every link into another studio page opens its plain telling. */
function carry(on: boolean) {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const to = carryHref(a.href, on);
    if (to !== a.href) a.href = to;
  }
}

function turn(i: number, origin: Origin = 'pointer', moveFocus = true) {
  if (!band || i < 0 || i >= CHAPTERS.length) return;
  band.show(i);
  if (moveFocus) band.el.focus({ preventScroll: true });
  // On a phone the chapter is long and "Next" is at its foot: the new chapter must start on screen, not above it.
  if (band.el.getBoundingClientRect().top < 0) band.el.scrollIntoView({ block: 'start', behavior: scrollBehaviorFor(origin, matchMedia('(prefers-reduced-motion: reduce)').matches) });
}

/** `from` says what the reader used: focus follows them (into the band on open; back to the invite on hide). */
function set(on: boolean, remember: boolean, from: 'invite' | 'band' | 'switch' | null = null) {
  clear();
  if (!on) document.querySelector('.pw-shell')?.remove();
  if (remember) { store(on ? 'on' : 'off'); dropParam(); }
  if (invite) invite.hidden = on;
  root.dataset.plain = on ? 'on' : 'off';
  switchBtn?.setAttribute('aria-pressed', String(on));
  carry(on);
  if (!on) {
    // Hiding from the band hands focus back to the invite that has returned; the invite and the switch keep their own.
    if (from === 'band') followBtn?.focus();
    return;
  }
  band = buildBand(() => set(false, true, 'band'), (i, origin) => turn(i, origin));
  // The band goes where the shell held its place (set from the head before first paint), else straight after the title row.
  const shell = document.querySelector('.pw-shell');
  if (shell) shell.replaceWith(band.el); else document.querySelector('.title-row')?.after(band.el);
  band.show(0);
  placeNotes();
  markFork();
  if (from) band.el.focus({ preventScroll: true });
}

WIDE.addEventListener('change', () => { if (band) placeNotes(); });

if (invite && followBtn) {
  followBtn.addEventListener('click', () => set(true, true, 'invite'));
  if (switchBtn) {
    switchBtn.hidden = false;
    switchBtn.addEventListener('click', () => set(switchBtn.getAttribute('aria-pressed') !== 'true', true, 'switch'));
  }
  const choice = resolvePlain(location.search, read());
  if (choice.remember) store(choice.on ? 'on' : 'off');
  set(choice.on, false);
}
