// Per-wish blocks are all in the page (static output); this shows the selected wish's and hides the rest.
import { STACKED_MAX } from '../lib/breakpoints';
import { originOfClick, scrollBehaviorFor } from '../lib/scroll';
import type { Origin } from '../lib/scroll';
import { onSelected, requestSelect } from './select';

onSelected((id) => {
  for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = el.dataset.for !== id;
});

// Where the tab is a column above the wish (below 960 px) the wish sits below it, so choosing one scrolls to it.
// Only a person's own choice scrolls: not the first paint, and not Play the chain.
document.addEventListener('owd:selected', (e) => {
  const user = (e as CustomEvent<{ user?: Origin | false }>).detail.user;
  if (!user || !matchMedia(`(max-width: ${STACKED_MAX}px)`).matches) return;
  // Pointer: smooth, unless reduced motion is on. Keyboard: jump, so focus and the view arrive together.
  const behavior = scrollBehaviorFor(user, matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.querySelector('[data-player]')?.scrollIntoView({ block: 'start', behavior });
});

// Any control that names a wish (the standing prices in the bill) selects it.
document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-select]');
  if (!el) return;
  // A link that names a wish (the room's "See the newest") is a plain link without script; with it, the page selects in place.
  if (el instanceof HTMLAnchorElement) e.preventDefault();
  requestSelect(el.dataset.select!, originOfClick(e));
});
