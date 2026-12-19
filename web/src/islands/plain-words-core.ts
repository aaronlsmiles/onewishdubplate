// The plain-words layer: turns the chapter band and the pinned notes on and off (method: the hub's docs/plain-words.md). A page gives it its words
// (chapters and notes) and where each note goes; the replay's are src/content/plainwords.ts (islands/plain-words.ts), the line art test's are
// src/content/p62.ts (islands/plain-words-p62.ts). The invite and the top-bar switch are in the HTML, hidden; everything else is built here with
// textContent, so with the layer off nothing of it is in the DOM. ?plain=1 or ?plain=0 wins, then the remembered choice (lib/plain.ts).
import { PENCIL_PATH, RING_PATH, type Chapter } from '../content/plainwords';
import { originOfClick, scrollBehaviorFor, type Origin } from '../lib/scroll';
import { PLAIN_KEY, carryHref, resolvePlain, withoutPlain } from '../lib/plain';

export interface PlainUi { label: string; follow: string; hide: string; switch: string; next: string; story: string }
/** Where a note goes: before the thing it explains, so it is read first. */
export interface Place { parent: Element; before: Element | null }
export interface PlainConfig<N extends string> {
  ui: PlainUi;
  chapters: readonly Chapter[];
  notes: Record<N, readonly string[]>;
  place: Record<N, () => Place | null>;
  /** Their change puts the notes where they now belong. */
  watch?: readonly MediaQueryList[];
  /** The layer has just been built (the replay rings its first fork here). */
  onBuilt?: () => void;
}

const SVG = 'http://www.w3.org/2000/svg';
const root = document.documentElement;

const invite = document.querySelector<HTMLElement>('[data-plain-invite]');
const followBtn = document.querySelector<HTMLButtonElement>('[data-plain-follow]');
const switchBtn = document.querySelector<HTMLButtonElement>('[data-plain-switch]');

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

export function startPlainWords<N extends string>(cfg: PlainConfig<N>): void {
  const { ui: UI, chapters: CHAPTERS, notes: NOTES, place: PLACE } = cfg;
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

  function note(id: N): HTMLElement {
    const n = el('div', 'pw-note');
    n.setAttribute('role', 'note');
    n.dataset.note = id;
    const t = text(NOTES[id]);
    t.prepend(el('span', 'sr-only', `${UI.label}: `));
    n.append(pencil(), t);
    return n;
  }

  function placeNotes() {
    document.querySelectorAll('.pw-note').forEach((e) => e.remove());
    for (const id of Object.keys(NOTES) as N[]) {
      const at = PLACE[id]();
      if (at) at.parent.insertBefore(note(id), at.before);
    }
  }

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
    cfg.onBuilt?.();
    if (from) band.el.focus({ preventScroll: true });
  }

  for (const q of cfg.watch ?? []) q.addEventListener('change', () => { if (band) placeNotes(); });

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
}
