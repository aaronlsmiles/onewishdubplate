// The page's selected wish: held in the URL (`?w=n010`), announced to the other islands as `owd:selected`.
import type { Origin } from '../lib/scroll';
import { DEFAULT_NODE, searchWith, selectedFromSearch } from '../lib/state';

const valid = [...new Set([...document.querySelectorAll<HTMLElement>('[data-node]')].map((g) => g.dataset.node!))];
let current = selectedFromSearch(location.search, valid, DEFAULT_NODE);

export const selected = (): string => current;

export function onSelected(fn: (id: string) => void): void {
  document.addEventListener('owd:selected', (e) => fn((e as CustomEvent<{ node: string }>).detail.node));
  fn(current);
}

/** Select a wish: update the URL in place (no history entry per wish) and tell every island. */
export function requestSelect(id: string, user: Origin | false = false): void {
  if (!valid.includes(id) || id === current) return;
  current = id;
  try {
    history.replaceState(null, '', `${location.pathname}${searchWith(location.search, id, DEFAULT_NODE)}${location.hash}`);
  } catch { /* replaceState can be blocked: the page still follows the selection */ }
  document.dispatchEvent(new CustomEvent('owd:selected', { detail: { node: id, user } }));
}
