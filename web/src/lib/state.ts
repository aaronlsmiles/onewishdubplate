/** Which wish is selected, and how that lives in the URL. `?w=n010` is the default; every other parameter (`?plain=1`) travels. */
export const DEFAULT_NODE = 'n010';
export const PARAM = 'w';

/** The selected wish from a query string, or the fallback when it is missing or not a wish on the page. */
export function selectedFromSearch(search: string, valid: readonly string[], fallback: string = DEFAULT_NODE): string {
  const w = new URLSearchParams(search).get(PARAM);
  return w !== null && valid.includes(w) ? w : fallback;
}

/** The query string with the selection set and every other parameter kept in place. The default is left out. */
export function searchWith(search: string, id: string, fallback: string = DEFAULT_NODE): string {
  const p = new URLSearchParams(search);
  if (id === fallback) p.delete(PARAM);
  else p.set(PARAM, id);
  const s = p.toString();
  return s ? `?${s}` : '';
}
