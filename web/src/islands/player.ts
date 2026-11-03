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
  const time = root.querySelector<HTMLElement>('[data-time]')!;
  const note = root.querySelector<HTMLElement>('[data-tick-note]')!;
  const errorLine = root.querySelector<HTMLElement>('[data-error]')!;
  const tickWrap = root.querySelector<HTMLElement>('[data-tick-wrap]')!;
  const retryBtn = root.querySelector<HTMLButtonElement>('[data-retry]')!;
  const keysNote = root.querySelector<HTMLElement>('[data-keys-note]')!;

  // Scripted: the page's own controls replace the native ones (without script the native controls stay).
  for (const v of [promise, bill]) v.removeAttribute('controls');
  for (const el of [playBtn, scrub, scrubWrap, tickWrap, time, keysNote]) el.hidden = false;

  let node = selected();
  let max = DEFAULT_DURATION;
  let priceAt = data[node]?.priceAt ?? 1;
  let last = 0; // the position at the previous look, for crossing the price
  let raf = 0;
  /** The person asked for playback. A stall pauses the clips without changing this. */
  let wantPlay = false;
  /** True once both clips have really started since the last play(): only then is a `waiting` a stall to hold the other clip for. */
  let flowing = false;
  let failed = false;

  const t = () => promise.currentTime;

  /** The readout is a plain span; the range's `aria-valuetext` is updated on input and while paused, never frame by frame during playback (a screen reader would chatter). */
  function paint(at: number, announce = false): void {
    const on = Math.min(at, max);
    scrub.value = String(on);
    const label = timeLabel(on, max);
    time.textContent = label;
    if (announce || !wantPlay) scrub.setAttribute('aria-valuetext', label);
    tick.classList.toggle('is-taken', on >= priceAt);
    playBtn.textContent = wantPlay ? 'Pause' : 'Play';
    playBtn.setAttribute('aria-label', wantPlay ? 'Pause both clips' : 'Play both clips');
    playBtn.disabled = failed;
  }

  function layoutTick(): void {
    scrub.max = String(max);
    scrubWrap.style.setProperty('--f', String(tickFraction(priceAt, max)));
  }

  function refreshRange(): void {
    max = scrubRange(promise.duration, bill.duration);
    layoutTick();
    paint(t());
  }

  /** Put both clips at `at` seconds. */
  function seek(at: number, announce = false): void {
    const to = Math.min(max, Math.max(0, at));
    promise.currentTime = to;
    bill.currentTime = to;
    last = to;
    paint(to, announce);
  }

  function takeHold(from: number, to: number): void {
    if (crossed(from, to, priceAt)) document.dispatchEvent(new CustomEvent('owd:price-taken', { detail: { node } }));
  }

  function pause(): void {
    wantPlay = false;
    flowing = false;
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
    if (!wantPlay) return;
    const now = t();
    // A clip that is seeking or short of data is left alone: pulling it back would only restart the stall.
    if (!bill.seeking && !promise.seeking && needsResync(now, bill.currentTime)) bill.currentTime = now;
    takeHold(last, now);
    last = now;
    if (now >= max - 0.02 || promise.ended) {
      finish();
      return;
    }
    paint(now);
    raf = requestAnimationFrame(loop);
  }

  const ready = () => promise.readyState >= 3 && bill.readyState >= 3;

  async function start(): Promise<void> {
    try {
      await Promise.all([promise.play(), bill.play()]);
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return; // a pause or a new load took over: nothing failed
      pause(); // the browser refused (power saving, say): stay paused, the button still works
      document.dispatchEvent(new CustomEvent('owd:player-failed'));
      return;
    }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  async function play(): Promise<void> {
    if (failed) return;
    if (t() >= max - 0.02) seek(0);
    wantPlay = true;
    paint(t());
    await start();
  }

  const toggle = () => (wantPlay ? pause() : void play());

  function clipFailed(): void {
    failed = true;
    pause();
    errorLine.hidden = false;
    paint(t());
  }

  // One clip running dry stops both, so the pair stays together; they start again when both have data.
  for (const v of [promise, bill]) {
    v.addEventListener('waiting', () => {
      if (!wantPlay || !flowing) return;
      flowing = false;
      promise.pause();
      bill.pause();
    });
    const resume = () => {
      if (!wantPlay || flowing || !ready()) return;
      if (!promise.paused && !bill.paused) {
        flowing = true; // both are running: from here a stall holds the pair
        return;
      }
      bill.currentTime = t();
      void start();
    };
    v.addEventListener('canplay', resume);
    v.addEventListener('playing', resume);
    v.addEventListener('error', clipFailed);
  }
  // A clip that failed before this script ran has already fired its error.
  if (promise.error || bill.error) clipFailed();

  function setNode(id: string): void {
    const d = data[id];
    if (!d) return;
    pause();
    node = id;
    priceAt = d.priceAt;
    max = DEFAULT_DURATION;
    failed = false;
    errorLine.hidden = true;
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

  // First paint: the tick and its note for the wish the URL names.
  layoutTick();
  paint(0);
  note.textContent = `The gold mark is where the price takes hold, at ${priceAt.toFixed(1)} s.`;

  promise.addEventListener('loadedmetadata', refreshRange);
  bill.addEventListener('loadedmetadata', refreshRange);
  // The clips may have reported their length before this script ran.
  if (promise.readyState >= 1 && bill.readyState >= 1) refreshRange();
  playBtn.addEventListener('click', toggle);
  for (const v of [promise, bill]) v.addEventListener('click', toggle);
  scrub.addEventListener('input', () => seek(Number(scrub.value), true));
  // "Try again": reload the current wish's clips.
  retryBtn.addEventListener('click', () => setNode(node));

  // The player's keys belong to the player: they act only while focus is inside it, so Space and Home still scroll the page elsewhere.
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as Element | null;
    if (!el || !root.contains(el)) return;
    const onRange = el === scrub;
    if (e.key === ' ') {
      if (el.closest('button, a')) return; // a focused button keeps Space for itself
      e.preventDefault();
      toggle();
    } else if (e.key === ',' || e.key === '.') {
      e.preventDefault();
      pause();
      const from = t();
      seek(stepTime(from, e.key === '.' ? 1 : -1, max));
      takeHold(from, t());
    } else if (e.key === 'Home' && !onRange) {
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

  onSelected((id) => {
    const d = data[id];
    if (d && (id !== node || promise.getAttribute('src') !== d.clips.wished.src)) setNode(id);
  });
}
