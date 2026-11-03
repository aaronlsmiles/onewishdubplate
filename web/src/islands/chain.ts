// Play the chain: the trunk's wishes in order, one pair at a time. Pressing the button again, or Escape, stops it.
import { STACKED_MAX } from '../lib/breakpoints';
import { onSelected, requestSelect } from './select';

const btn = document.querySelector<HTMLButtonElement>('[data-chain]');
const ids = (btn?.dataset.chainIds ?? '').split(',').filter(Boolean);

if (btn && ids.length) {
  btn.hidden = false;
  let running = false;
  let at = -1;
  let timer = 0;

  // While it runs, the button says where the chain is: "Stop the chain · 3 of 7".
  const label = () => { btn.textContent = running ? `Stop the chain · ${Math.max(1, at + 1)} of ${ids.length}` : 'Play the chain'; };

  function stop(): void {
    if (!running) return;
    running = false;
    window.clearTimeout(timer);
    document.dispatchEvent(new CustomEvent('owd:player', { detail: { type: 'pause' } }));
    label();
  }

  function step(i: number): void {
    if (!running) return;
    if (i >= ids.length) {
      running = false;
      label();
      return;
    }
    at = i;
    label();
    requestSelect(ids[i]!);
    document.dispatchEvent(new CustomEvent('owd:player', { detail: { type: 'play' } }));
  }

  btn.addEventListener('click', () => {
    if (running) return stop();
    running = true;
    at = -1;
    label();
    // Always from the trunk's first wish. Where the wish sits below the tab, bring it into view once, as the chain starts.
    if (matchMedia(`(max-width: ${STACKED_MAX}px)`).matches) document.querySelector('[data-player]')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    step(0);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(); });
  document.addEventListener('owd:ended', () => {
    if (!running) return;
    timer = window.setTimeout(() => step(at + 1), 400);
  });
  document.addEventListener('owd:player-failed', stop);
  // Choosing another wish by hand ends the chain.
  onSelected((id) => { if (running && id !== ids[at]) stop(); });
}
