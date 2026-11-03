// Per-wish blocks are all in the page (static output); this shows the selected wish's and hides the rest.
import { onSelected } from './select';

onSelected((id) => {
  for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = el.dataset.for !== id;
});

// Where the tab is a column (phone and tablet) the wish sits below it, so choosing one scrolls to it.
// Only a person's own choice scrolls: not the first paint, and not Play the chain.
document.addEventListener('owd:selected', (e) => {
  if (!(e as CustomEvent<{ user?: boolean }>).detail.user || !matchMedia('(max-width: 1099px)').matches) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('[data-player]')?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
});
