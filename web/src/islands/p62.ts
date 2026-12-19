// The line art test page: the seed switch, "Play the row", the in-place viewer, and the one-wish view below 960 px.
//
// Everything the page says is already in the HTML (both seeds, every cell as a link to its clip). This adds behaviour and builds the viewer's content from the
// page's own data (lib/p62.ts), so a reader without script still gets the grid, the totals for the first seed and every clip as a plain link.
import { GRID, LOOKS, VIEWER, type LookId } from '../content/p62';
import {
  COUNTERS, SHIPPED, WISHES, clipM1, clipUrl, countText, firstStill, formatAddress, lastStill, onFrame, ninth, parseAddress, resolve, srcset, titleOf, wishText,
  type Address, type Counter, type Ev, type Frame, type Resolved, type Seed,
} from '../lib/p62';

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const PHONE_Q = matchMedia('(max-width: 959px)');

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const LOOK_IDS = LOOKS.map((l) => l.id);
let seed: Seed = root.dataset.seed === '2' ? 2 : 1;

// ---- The viewer's content, shared by the dialog and the one-wish view -----------------------------------------------------------

function pins(r: Resolved, frame: Frame): HTMLElement {
  const wrap = h('div', 'pins');
  wrap.setAttribute('aria-hidden', 'true');
  const cells = Array.from({ length: 9 }, () => h('div', 'pin-cell'));
  const whole = h('div', 'pin-whole');
  wrap.append(...cells, whole);
  for (const counter of COUNTERS) {
    r.events[counter].forEach((e, i) => {
      if (!onFrame(e, frame)) return;
      const at = ninth(e.cell);
      if (!at) return;
      const pin = h('span', `pin ${e.asked === 'no' ? 'pin--unasked' : 'pin--asked'}${counter === 'fable' ? ' pin--f' : ''}`);
      if (counter === 'fable') pin.append(h('small', '', 'F'), String(i + 1)); else pin.textContent = String(i + 1);
      (at === 'whole' ? whole : cells[at.row * 3 + at.col]!).append(pin);
    });
  }
  return wrap;
}

const FRAME_SIZES = '(min-width: 1100px) 380px, 100vw';

function frameFigure(r: Resolved, frame: Frame): HTMLElement {
  const fig = h('figure', 'lat-frame');
  const box = h('div', 'lat-fimg');
  const img = h('img');
  const url = frame === 'first' ? (w: 384 | 768) => firstStill(r, w) : (w: 384 | 768) => lastStill(r, w);
  img.src = url(768);
  img.srcset = srcset(url);
  img.sizes = FRAME_SIZES;
  img.alt = '';
  img.width = 768; img.height = 432;
  box.append(img, pins(r, frame));
  fig.append(box, h('figcaption', '', frame === 'first' ? VIEWER.first : VIEWER.last));
  return fig;
}

function eventLine(counter: Counter, n: number, e: Ev): HTMLElement {
  const li = h('li', 'ev');
  const num = h('span', 'ev-n');
  if (counter === 'fable') num.append(h('small', '', 'F'));
  num.append(`${n}.`);
  li.append(num, ' ', h('span', 'ev-t', `${e.type}: ${e.what}`), ' ', h('span', 'ev-a', `· ${e.asked === 'no' ? VIEWER.notAsked : VIEWER.asked}`));
  if (e.cell === 'whole') li.append(' ', h('span', 'ev-a', `· ${VIEWER.whole}`));
  return li;
}

function lists(r: Resolved): HTMLElement {
  const wrap = h('div', 'lat-lists');
  for (const counter of COUNTERS) {
    const sec = h('section', 'lat-list');
    sec.append(h('h3', '', counter === 'opus' ? VIEWER.opus : VIEWER.fable));
    const evs = r.events[counter];
    if (!evs.length) sec.append(h('p', 'ev-none', VIEWER.none));
    else { const ol = h('ol'); evs.forEach((e, i) => ol.append(eventLine(counter, i + 1, e))); sec.append(ol); }
    wrap.append(sec);
  }
  return wrap;
}

/** The clip, or the one line that says it did not load. A clip the page has no file for yet reads the same as one the network dropped. */
function video(r: Resolved, opts: { autoplay: boolean }): HTMLElement {
  const box = h('div', 'lat-vid');
  const v = h('video');
  v.controls = true; v.muted = true; v.playsInline = true;
  v.preload = opts.autoplay ? 'auto' : 'none';
  v.poster = lastStill(r, 768);
  v.width = 960; v.height = 540;
  v.setAttribute('aria-label', titleOf(r));
  const err = h('p', 'clip-error', `${GRID.clipFailed} `);
  err.setAttribute('role', 'status');
  err.hidden = true;
  const retry = h('button', '', GRID.retry);
  retry.type = 'button';
  err.append(retry);
  v.addEventListener('error', () => { err.hidden = false; });
  retry.addEventListener('click', () => { err.hidden = true; v.load(); if (opts.autoplay) void v.play().catch(() => undefined); });
  v.src = clipUrl(r);
  box.append(v, err);
  if (opts.autoplay && !reduced.matches) void v.play().catch(() => undefined);
  return box;
}

function replayLink(r: Resolved): HTMLElement | null {
  if (!r.shipped) return null;
  const a = h('a', 'lat-replay', GRID.replay.replace(' →', ''));
  a.href = `/?w=${r.shipped.node}`;
  const arrow = h('span', '', ' →');
  arrow.setAttribute('aria-hidden', 'true');
  a.append(arrow);
  return a;
}

function detail(r: Resolved, inline: boolean): HTMLElement {
  const d = h('div', 'lat-detail');
  d.append(video(r, { autoplay: !inline }));
  if (inline) {
    const n = h('p', 'lat-count', countText(clipM1(r.wish, r.look, r.seed), GRID.unasked));
    d.append(n);
  }
  const link = replayLink(r);
  if (link) d.append(link);
  const frames = h('div', 'lat-frames');
  frames.append(frameFigure(r, 'first'), frameFigure(r, 'last'));
  d.append(frames, lists(r));
  return d;
}

// ---- The addresses --------------------------------------------------------------------------------------------------------------

const move = (a: Address, look: number, wish: number): Address => {
  const li = Math.min(LOOK_IDS.length - 1, Math.max(0, LOOK_IDS.indexOf(a.look) + look));
  const wi = Math.min(WISHES.length - 1, Math.max(0, WISHES.findIndex((w) => w.id === a.wish) + wish));
  return { wish: WISHES[wi]!.id, look: LOOK_IDS[li]!, seed: a.seed };
};

let opened: Address | null = null;
let phone: Address = { wish: WISHES[0]!.id, look: 'L', seed };

const cellOf = (a: Address): HTMLElement | null => document.querySelector<HTMLElement>(`.lat-l[data-clip="${a.look === SHIPPED ? `${a.wish}-P02` : formatAddress(a)}"]`);

/** The opened cell keeps its gold loop after the viewer closes, until another is opened. */
function markOpened() {
  for (const e of document.querySelectorAll('.lat-l.is-opened')) e.classList.remove('is-opened');
  if (opened) cellOf(opened)?.classList.add('is-opened');
}

function writeHash(a: Address | null) {
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}${a ? `#${formatAddress(a)}` : ''}`);
  } catch { /* replaceState can be blocked: the viewer still works */ }
}

// ---- The dialog -----------------------------------------------------------------------------------------------------------------

const dialog = document.querySelector<HTMLDialogElement>('dialog[data-viewer]');
const vbody = dialog?.querySelector<HTMLElement>('[data-vbody]');
const vtitle = dialog?.querySelector<HTMLElement>('[data-vtitle]');
let returnTo: HTMLElement | null = null;

function emptyDialog() {
  const v = vbody?.querySelector('video');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); } // load() drops the buffer, so a closed clip stops downloading
  vbody?.replaceChildren();
}

function showInDialog(a: Address) {
  if (!dialog || !vbody || !vtitle) return;
  const r = resolve(a);
  emptyDialog();
  vtitle.textContent = titleOf(r);
  vbody.append(detail(r, false));
  vbody.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  warmNeighbours(a);
}

/** The stills of the four neighbours (another look, another wish), so an arrow key shows its frames at once. */
function warmNeighbours(a: Address) {
  for (const [dl, dw] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const to = move(a, dl, dw);
    if (formatAddress(to) === formatAddress(a)) continue;
    const n = resolve(to);
    for (const url of [(w: 384 | 768) => firstStill(n, w), (w: 384 | 768) => lastStill(n, w)]) {
      const img = new Image();
      img.sizes = FRAME_SIZES;
      img.srcset = srcset(url);
      img.src = url(768);
    }
  }
}

function open(a: Address, from?: HTMLElement | null) {
  opened = a;
  markOpened();
  if (from) returnTo = from;
  if (a.seed !== seed && a.look !== SHIPPED) setSeed(a.seed, false);
  if (PHONE_Q.matches || !dialog || typeof dialog.showModal !== 'function') { phone = { ...a, seed }; renderPhone(); writeHash({ ...a, seed }); return; }
  showInDialog({ ...a, seed });
  writeHash({ ...a, seed });
}

if (dialog && typeof dialog.showModal === 'function') {
  dialog.querySelector('[data-vclose]')!.addEventListener('click', () => dialog.close());
  // A press outside closes only when it began outside too: a drag that starts on the clip's seek bar and ends on the backdrop must not close the viewer.
  let downOutside = false;
  const outside = (ev: MouseEvent) => {
    const r = dialog.getBoundingClientRect();
    return ev.target === dialog && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom);
  };
  dialog.addEventListener('pointerdown', (ev) => { downOutside = outside(ev); });
  dialog.addEventListener('click', (ev) => { if (downOutside && outside(ev)) dialog.close(); downOutside = false; });
  dialog.addEventListener('close', () => {
    // The dialog fades out over 160 ms: pause the clip now, but keep the content until the fade is done, or the box collapses while it fades.
    dialog.querySelector('video')?.pause();
    setTimeout(() => { if (!dialog.open) emptyDialog(); }, reduced.matches ? 0 : 180);
    writeHash(null);
    const cell = opened ? cellOf(opened) : null;
    (cell ?? returnTo)?.focus();
  });
  dialog.addEventListener('keydown', (ev) => {
    if (!opened || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const t = ev.target as HTMLElement;
    // The clip's own controls use the arrows to seek.
    if (['VIDEO', 'INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
    const by: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = by[ev.key];
    if (!d) return;
    ev.preventDefault();
    const next = move({ ...opened, seed }, d[0], d[1]);
    if (formatAddress(next) === formatAddress({ ...opened, seed })) return;
    open(next);
  });
  // Leaving for a phone-sized window turns the dialog into the one-wish view.
  PHONE_Q.addEventListener('change', () => { if (PHONE_Q.matches && dialog.open) dialog.close(); });
}

document.addEventListener('click', (ev) => {
  // A modified click keeps the browser's own meaning (a new tab, a download).
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const a = (ev.target as Element).closest<HTMLAnchorElement>('a.lat-l');
  if (!a) return;
  const addr = addressOfCell(a);
  if (!addr) return;
  ev.preventDefault();
  open(addr, a);
});

function addressOfCell(a: HTMLElement): Address | null {
  const clip = a.dataset.clip ?? '';
  return parseAddress(clip.endsWith('-P02') ? `${clip}-${seed}` : clip);
}

function fromHash() {
  const a = parseAddress(location.hash);
  if (!a) { if (dialog?.open) dialog.close(); return; }
  open(a, cellOf(a));
}
window.addEventListener('hashchange', () => { if (location.hash !== (opened ? `#${formatAddress({ ...opened, seed })}` : '')) fromHash(); });

// ---- The seed switch ------------------------------------------------------------------------------------------------------------

const seedWraps = [...document.querySelectorAll<HTMLElement>('[data-seed-switch]')];
const strip = document.querySelector<HTMLElement>('[data-strip]');
const stripLines: string[] = JSON.parse(strip?.dataset.lines ?? '[]');
const seedButtons = [...document.querySelectorAll<HTMLButtonElement>('button[data-seed]')];

/** The second seed's stills are not fetched until it is asked for. */
function hydrate(s: Seed) {
  for (const img of document.querySelectorAll<HTMLImageElement>(`.lat-l.s${s} img[data-src]`)) {
    img.srcset = img.dataset.srcset ?? '';
    img.src = img.dataset.src!;
    delete img.dataset.src;
    delete img.dataset.srcset;
  }
}

function setSeed(s: Seed, user: boolean) {
  seed = s;
  root.dataset.seed = String(s);
  for (const b of seedButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.seed) === s));
  hydrate(s);
  if (strip && stripLines[s - 1]) strip.textContent = stripLines[s - 1]!;
  stopAllRows();
  try {
    const u = new URL(location.href);
    if (s === 1) u.searchParams.delete('seed'); else u.searchParams.set('seed', String(s));
    history.replaceState(null, '', `${u.pathname}${u.search}${u.hash}`);
  } catch { /* blocked: the page still follows the switch */ }
  markOpened();
  if (user) { phone = { ...phone, seed: s }; renderPhone(); if (PHONE_Q.matches && location.hash) writeHash(phone); }
}

/** Seed 2's visible stills, fetched and decoded, so the first switch fades onto pictures and not onto empty boxes. */
let seed2Ready = false;
async function readySeed2(ms: number) {
  hydrate(2);
  const vh = innerHeight;
  const pending: Promise<unknown>[] = [];
  for (const img of document.querySelectorAll<HTMLImageElement>('.lat-l.s2 img')) {
    const r = img.getBoundingClientRect();
    if (r.width > 0 && r.bottom > 0 && r.top < vh) pending.push(img.decode().catch(() => undefined));
  }
  if (PHONE_Q.matches) {
    for (const b of plooks) {
      const img = new Image();
      img.src = lastStill({ wish: phone.wish, look: b.dataset.look as LookId, seed: 2 }, 384);
      pending.push(img.decode().catch(() => undefined));
    }
  }
  await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, ms))]);
  seed2Ready = true;
}

let flips = 0;
if (seedWraps.length) {
  for (const w of seedWraps) w.removeAttribute('data-pending');
  for (const b of seedButtons) {
    const s = Number(b.dataset.seed) as Seed;
    if (s === 2) {
      const warm = () => hydrate(2);
      for (const ev of ['pointerenter', 'focusin', 'touchstart'] as const) b.addEventListener(ev, warm, { once: true, passive: true });
    }
    b.addEventListener('click', async () => {
      const mine = (flips += 1); // a later click wins over one still waiting on pictures
      if (s === 2 && !seed2Ready) await readySeed2(250);
      if (mine === flips && s !== seed) setSeed(s, true);
    });
  }
  const idle = () => {
    const ric = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(() => hydrate(2), { timeout: 2000 }); else setTimeout(() => hydrate(2), 2000);
  };
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
}

// ---- Play the row ---------------------------------------------------------------------------------------------------------------

interface Playing { videos: HTMLVideoElement[]; button: HTMLButtonElement; token: number }
const playing = new Map<HTMLTableRowElement, Playing>();
let tokens = 0;

function stopRow(tr: HTMLTableRowElement) {
  const p = playing.get(tr);
  if (!p) return;
  for (const v of p.videos) { v.pause(); v.removeAttribute('src'); v.load(); v.closest('.lat-still')?.querySelector('.lat-err')?.remove(); v.remove(); }
  tr.querySelectorAll('.lat-err').forEach((e) => e.remove());
  p.button.textContent = GRID.play;
  p.button.removeAttribute('data-playing');
  playing.delete(tr);
}
function stopAllRows() { for (const tr of [...playing.keys()]) stopRow(tr); }

async function playRow(tr: HTMLTableRowElement, button: HTMLButtonElement) {
  stopRow(tr);
  const token = (tokens += 1);
  const videos: HTMLVideoElement[] = [];
  const state: Playing = { videos, button, token };
  playing.set(tr, state);
  button.textContent = GRID.stop;
  button.dataset.playing = '';
  const layers = [...tr.querySelectorAll<HTMLAnchorElement>(`td.lat-c:not([data-arm="P02"]) .lat-l.s${seed}`)];
  const ready: Promise<void>[] = [];
  let failed = 0;
  for (const layer of layers) {
    const still = layer.querySelector<HTMLElement>('.lat-still')!;
    const v = h('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.src = layer.href;
    still.append(v);
    videos.push(v);
    ready.push(new Promise<void>((done) => {
      v.addEventListener('canplay', () => done(), { once: true });
      v.addEventListener('error', () => {
        failed += 1;
        const err = h('p', 'lat-err clip-error', `${GRID.clipFailed} `);
        err.setAttribute('role', 'status');
        const retry = h('button', '', GRID.retry);
        retry.type = 'button';
        retry.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); void playRow(tr, button); });
        err.append(retry);
        v.remove();
        still.append(err);
        done();
      }, { once: true });
    }));
  }
  // Start together: wait for every clip to be ready (or to fail), but never longer than a few seconds.
  await Promise.race([Promise.all(ready), new Promise((r) => setTimeout(r, 6000))]);
  if (playing.get(tr)?.token !== token) return;
  const live = videos.filter((v) => v.isConnected);
  let left = live.length;
  const settle = () => { left -= 1; if (left <= 0 && playing.get(tr)?.token === token && !failed) { button.textContent = GRID.play; button.removeAttribute('data-playing'); } };
  if (!live.length) { button.textContent = GRID.play; button.removeAttribute('data-playing'); return; }
  // The clips stay hidden until the whole row can play, so no cell shows a grey box while its neighbours load.
  for (const v of live) { v.addEventListener('ended', settle, { once: true }); v.currentTime = 0; v.dataset.live = ''; void v.play().catch(() => settle()); }
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-play]')) {
  btn.hidden = false;
  btn.addEventListener('click', () => {
    const tr = btn.closest('tr') as HTMLTableRowElement;
    if (btn.hasAttribute('data-playing')) stopRow(tr); else void playRow(tr, btn);
  });
}
// Space on a focused row does the same, from a cell as well as from the button.
document.addEventListener('keydown', (ev) => {
  if (ev.key !== ' ' || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const t = ev.target as HTMLElement;
  if (t.closest('dialog') || t.tagName === 'BUTTON') return;
  const cell = t.closest<HTMLElement>('a.lat-l');
  const tr = cell?.closest('tr') as HTMLTableRowElement | null;
  const btn = tr?.querySelector<HTMLButtonElement>('[data-play]');
  if (!tr || !btn) return;
  ev.preventDefault();
  btn.click();
});

// ---- Below 960 px: one wish at a time -------------------------------------------------------------------------------------------

const pstage = document.querySelector<HTMLElement>('[data-pstage]');
const pid = document.querySelector<HTMLElement>('[data-pid]');
const pwish = document.querySelector<HTMLElement>('[data-pwish]');
const plooks = [...document.querySelectorAll<HTMLButtonElement>('[data-look]')];

function renderPhone() {
  if (!pstage) return;
  const r = resolve({ ...phone, seed });
  if (pid) pid.textContent = phone.wish;
  if (pwish) { pwish.textContent = wishText(phone.wish); pwish.title = wishText(phone.wish); }
  for (const b of plooks) {
    const look = b.dataset.look as LookId;
    b.setAttribute('aria-pressed', String(look === phone.look));
    const img = b.querySelector('img');
    const next = lastStill({ wish: phone.wish, look, seed }, 384);
    if (img && !img.src.endsWith(next)) img.src = next;
    const n = b.querySelector('.lat-lcount');
    if (n) n.textContent = countText(clipM1(phone.wish, look, seed), GRID.unasked);
  }
  const v = pstage.querySelector('video');
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
  const head = h('h3', 'lat-phead', titleOf(r));
  pstage.replaceChildren(head, detail(r, true));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-step]')) {
    const i = WISHES.findIndex((w) => w.id === phone.wish) + Number(b.dataset.step);
    b.disabled = i < 0 || i >= WISHES.length;
  }
}

function setPhone(next: Partial<Address>) {
  phone = { ...phone, ...next, seed };
  renderPhone();
  writeHash(phone);
  opened = phone;
  markOpened();
}

if (pstage) {
  document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => b.addEventListener('click', () => {
    const i = Math.min(WISHES.length - 1, Math.max(0, WISHES.findIndex((w) => w.id === phone.wish) + Number(b.dataset.step)));
    setPhone({ wish: WISHES[i]!.id });
  }));
  for (const b of plooks) b.addEventListener('click', () => setPhone({ look: b.dataset.look as LookId }));
  PHONE_Q.addEventListener('change', () => { if (PHONE_Q.matches) { if (opened) phone = { ...opened, seed }; renderPhone(); } else { const v = pstage.querySelector('video'); v?.pause(); if (opened && location.hash) showInDialog({ ...opened, seed }); } });
}

// ---- Start ----------------------------------------------------------------------------------------------------------------------

root.dataset.seed = String(seed);
for (const b of seedButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.seed) === seed));
hydrate(seed);
if (strip && stripLines[seed - 1]) strip.textContent = stripLines[seed - 1]!;
phone = { ...phone, seed };
const first = parseAddress(location.hash);
if (first && (first.seed !== seed && first.look !== SHIPPED)) setSeed(first.seed, false);
if (PHONE_Q.matches) { if (first) phone = { ...first, seed }; renderPhone(); }
if (first) { opened = { ...first, seed }; markOpened(); if (!PHONE_Q.matches) open({ ...first, seed }, cellOf(first)); }
