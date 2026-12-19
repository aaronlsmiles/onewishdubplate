import { existsSync, readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import { expect, test as base } from './helpers';

export { expect };

const media = new URL('../.p62-media/', import.meta.url).pathname;
const fallback = readFileSync(new URL('./fixtures/clip.mp4', import.meta.url));
const PATH = /\/onewishdubplate\/p62\/clips\/([A-Za-z0-9]+)\/([\w-]+\.mp4)$/;

function serve(route: Route, body: Buffer) {
  const range = route.request().headers()['range'];
  const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null;
  const type = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' };
  if (!m) return route.fulfill({ status: 200, body, headers: { ...type, 'content-length': String(body.length) } });
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
  return route.fulfill({ status: 206, body: body.subarray(start, end + 1), headers: { ...type, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': String(end - start + 1) } });
}

/** Clips the test page asks the media host for. A clip is served from web/.p62-media/ when the copy is there, and from the 5 s fixture when it is not (a fresh checkout has no copies). */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.route('https://media.studionephele.com/onewishdubplate/p62/clips/**', async (route) => {
      const m = PATH.exec(new URL(route.request().url()).pathname);
      const file = m ? `${media}${m[1]}/${m[2]}` : '';
      return serve(route, m && existsSync(file) ? readFileSync(file) : fallback);
    });
    await use(page);
  },
});

/** Everything that would show in the console of a person's browser: errors, warnings, uncaught exceptions and any failed fetch. */
export function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return errors;
}

export const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export const PAGE = '/does-line-art-hide-less';
