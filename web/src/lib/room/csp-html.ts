// A page under the room's policy (headers.ts) carries no inline script, no inline style, no event-handler attribute and no script or style from another
// host. This reads one page's HTML and says what breaks that, so a test can hold the built room to it.

/** What in this HTML a Content-Security-Policy of script-src 'self' and style-src 'self' (no 'unsafe-inline') would refuse. Empty means it all loads. */
export function inlineContent(html: string): string[] {
  const bad: string[] = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] ?? '';
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase();
    const src = /\bsrc\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
    // A data block (JSON) is not run, so the policy does not touch it.
    if (type === 'application/json' || type === 'application/ld+json') continue;
    if (src === undefined) bad.push(`an inline script: ${(m[2] ?? '').trim().slice(0, 60) || '(empty)'}`);
    else if (!/^\/(?!\/)/.test(src)) bad.push(`a script from elsewhere: ${src}`);
  }
  if (/<style\b/i.test(html)) bad.push('a <style> element');
  for (const m of html.matchAll(/<[a-z][^>]*?\sstyle\s*=\s*["'][^"']*["']/gi)) bad.push(`a style attribute: ${m[0].slice(0, 60)}`);
  for (const m of html.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) bad.push(`an event-handler attribute: ${m[1]}`);
  if (/\bjavascript:/i.test(html)) bad.push('a javascript: URL');
  for (const m of html.matchAll(/<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*>/gi)) {
    const href = /\bhref\s*=\s*["']([^"']*)["']/i.exec(m[0])?.[1] ?? '';
    if (!/^\/(?!\/)/.test(href)) bad.push(`a stylesheet from elsewhere: ${href}`);
  }
  return bad;
}
