// The player: two clips, one scrubber. The promise is the master; the bill follows it.
import { DEFAULT_DURATION, crossed, needsResync, scrubRange, stepTime, tickFraction, timeLabel } from '../lib/player';
import { onSelected, selected } from './select';

interface ClipData { src: string; poster: string }
interface NodeData { priceAt: number; clips: { wished: ClipData; billed: ClipData } }

const root = document.querySelector<HTMLElement>('[data-player]');
if (root) {
  const data: Record<string, NodeData> = JSON.parse(document.getElementById('owd-clips')!.textContent!);
  const promise = root.querySelector<HTMLVideoElement>('video[data-clip="wished"]')!;
  const bill = root.querySelector<HTMLVideoElement>('video[data-clip="billed"]')!;
  const playBtn = root.querySelector<HTMLButtonElement>('[data-play]')!;
  const scrub = root.querySelector<HTMLInputElement>('[data-scrub]')!;
  const scrubWrap = root.querySelector<HTMLElement>('[data-scrub-wrap]')!;
  const tick = root.querySelector<HTMLElement>('[data-tick]')!;
  const time = root.querySelector<HTMLOutputElement>('[data-time]')!;
  const note = root.querySelector<HTMLElement>('[data-tick-note]')!;

  // Scripted: the page's own controls replace the native ones.
  for (const v of [promise, bill]) v.removeAttribute('controls');
  playBtn.hidden = false;
  scrub.hidden = false;

  let node = selected();
  let max = DEFAULT_DURATION;
  let priceAt = data[node]?.priceAt ?? 1;
  let last = 0; // the position at the previous look, for crossing the price
  let raf = 0;

  const playing = () => !promise.paused && !promise.ended;
  const t = () => promise.currentTime;

  function paint(at: number): void {
    scrub.value = String(at);
    time.textContent = timeLabel(at, max);
    tick.classList.toggle('is-taken', at >= priceAt);
    playBtn.textContent = playing() ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-label', playing() ? 'Pause both clips' : 'Play both clips');
  }

  function layoutTick(): void {
    scrub.max = String(max);
    scrubWrap.style.setProperty('--f', String(tickFraction(priceAt, max)));
  }

  function refreshRange(): void {
    max = scrubRange(promise.duration, bill.duration);
    layoutTick();
    paint(Math.min(t(), max));
  }

  /** Put both clips at `at` seconds. */
  function seek(at: number): void {
    const to = Math.min(max, Math.max(0, at));
    promise.currentTime = to;
    bill.currentTime = to;
    last = to;
    paint(to);
  }

  function takeHold(from: number, to: number): void {
    if (crossed(from, to, priceAt)) document.dispatchEvent(new CustomEvent('owd:price-taken', { detail: { node } }));
  }

  function pause(): void {
    cancelAnimationFrame(raf);
    promise.pause();
    bill.pause();
    paint(t());
  }

  function finish(): void {
    pause();
    seek(max);
    document.dispatchEvent(new CustomEvent('owd:ended', { detail: { node } }));
  }

  function loop(): void {
    const now = t();
    if (needsResync(now, bill.currentTime)) bill.currentTime = now;
    takeHold(last, now);
    last = now;
    if (now >= max - 0.02 || promise.ended) {
      finish();
      return;
    }
    paint(now);
    if (playing()) raf = requestAnimationFrame(loop);
  }

  async function play(): Promise<void> {
    if (t() >= max - 0.02) seek(0);
    try {
      await Promise.all([promise.play(), bill.play()]);
    } catch {
      pause(); // the browser refused (power saving, say): stay paused, the button still works
      document.dispatchEvent(new CustomEvent('owd:player-failed'));
      return;
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    paint(t());
  }

  const toggle = () => (playing() ? pause() : void play());

  function setNode(id: string): void {
    const d = data[id];
    if (!d) return;
    pause();
    node = id;
    priceAt = d.priceAt;
    max = DEFAULT_DURATION;
    for (const [v, c] of [[promise, d.clips.wished], [bill, d.clips.billed]] as const) {
      if (v.getAttribute('src') !== c.src) v.setAttribute('src', c.src);
      v.setAttribute('poster', c.poster);
      v.load();
    }
    last = 0;
    layoutTick();
    paint(0);
    note.textContent = `The gold mark is where the price takes hold, at ${priceAt.toFixed(1)} s.`;
  }

  promise.addEventListener('loadedmetadata', refreshRange);
  bill.addEventListener('loadedmetadata', refreshRange);
  playBtn.addEventListener('click', toggle);
  for (const v of [promise, bill]) v.addEventListener('click', toggle);
  scrub.addEventListener('input', () => seek(Number(scrub.value)));

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as Element | null;
    // The tab and text fields keep their own keys; a focused button keeps Space for itself.
    if (el?.closest('[data-node], textarea, select, input:not([type="range"])')) return;
    if (e.key === ' ') {
      if (el?.closest('button, a')) return;
      e.preventDefault();
      toggle();
    } else if (e.key === ',' || e.key === '.') {
      e.preventDefault();
      pause();
      const from = t();
      seek(stepTime(from, e.key === '.' ? 1 : -1, max));
      takeHold(from, t());
    } else if (e.key === 'Home') {
      e.preventDefault();
      seek(0);
    }
  });

  // Commands from the page (Play the chain).
  document.addEventListener('owd:player', (e) => {
    const type = (e as CustomEvent<{ type: 'play' | 'pause' }>).detail.type;
    if (type === 'pause') pause();
    else {
      seek(0);
      void play();
    }
  });

  onSelected((id) => { if (id !== node || !promise.getAttribute('src')?.includes(id)) setNode(id); });
}
