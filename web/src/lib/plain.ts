/** Whether the plain-words layer is on: a `?plain=1` or `?plain=0` link wins (and is remembered), then the stored choice, then off. */
export interface PlainChoice { on: boolean; remember: boolean }

export const PLAIN_KEY = 'owd-plain';

export function resolvePlain(search: string, stored: string | null): PlainChoice {
  const q = new URLSearchParams(search).get('plain');
  if (q === '1') return { on: true, remember: true };
  if (q === '0') return { on: false, remember: true };
  return { on: stored === 'on', remember: false };
}

/** The studio's other pages that have the same layer. The sites share no storage, so the choice travels on links into them. */
export const STUDIO_PAGE_HOSTS: readonly string[] = ['studionephele.com', 'www.studionephele.com', 'stilldrawn.studionephele.com'];

/** A link into another studio page with the layer on opens its plain telling (`?plain=1`); with it off the link is left plain. Others are returned unchanged. */
export function carryHref(href: string, on: boolean): string {
  let u: URL;
  try { u = new URL(href); } catch { return href; }
  if (!STUDIO_PAGE_HOSTS.includes(u.host)) return href;
  if (on) u.searchParams.set('plain', '1'); else u.searchParams.delete('plain');
  return u.href;
}

/** The address without `?plain=`: a reader's own click settles the choice, so a reload keeps what they chose. Null when there is nothing to drop. */
export function withoutPlain(href: string): string | null {
  const u = new URL(href);
  if (!u.searchParams.has('plain')) return null;
  u.searchParams.delete('plain');
  return u.href;
}
