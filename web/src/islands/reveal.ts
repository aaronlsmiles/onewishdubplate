// Per-wish blocks are all in the page (static output); this shows the selected wish's and hides the rest.
import { onSelected } from './select';

onSelected((id) => {
  for (const el of document.querySelectorAll<HTMLElement>('[data-for]')) el.hidden = el.dataset.for !== id;
});
