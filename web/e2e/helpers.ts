import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { World } from '@owd/engine/schema';

export { expect };

/** The exported world, validated against the engine's schema (read from disk: Playwright's loader does not take the JSON import the page uses). */
export const world = World.parse(JSON.parse(readFileSync(new URL('../src/data/world.json', import.meta.url), 'utf8')));

const clip = new URL('./fixtures/clip.mp4', import.meta.url).pathname;

/**
 * Every test but the live smoke test plays a 5 s local clip in place of the media host's clips, so the suite does not depend on the network.
 * The fixture is served with range support, as the real host does.
 */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const body = readFileSync(clip);
    await page.route('https://media.studionephele.com/**', async (route) => {
      const range = route.request().headers()['range'];
      const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null;
      if (!m) return route.fulfill({ status: 200, body, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(body.length) } });
      const start = Number(m[1]);
      const end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
      return route.fulfill({
        status: 206,
        body: body.subarray(start, end + 1),
        headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': String(end - start + 1) },
      });
    });
    await use(page);
  },
});
