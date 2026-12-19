// break-ui on the line art test page built from test/worst/p62-json.ts: a 500-character wish, one clip with 14 events in one ninth, a clip that
// will not load, and a row of zeros. The shipped build never contains this data.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { WORST } from '../test/worst/p62-worst';

const PAGE = '/does-line-art-hide-less';
const clip = readFileSync(new URL('../e2e/fixtures/clip.mp4', import.meta.url));
const viewer = (page: Page) => page.locator('dialog[data-viewer]');

test.beforeEach(async ({ page }) => {
  await page.route('https://media.studionephele.com/**', (route) => {
    if (route.request().url().endsWith(`/${WORST.missing.arm}/${WORST.missing.file}`)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, body: clip, headers: { 'content-type': 'video/mp4', 'content-length': String(clip.length), 'accept-ranges': 'bytes' } });
  });
});

const widths = [1440, 1100, 1024, 768, 390, 360, 320] as const;
for (const width of widths) {
  test(`no sideways scroll and nothing escapes the page (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const q of ['', '?plain=1', '?seed=2']) {
      await page.goto(PAGE + q);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), q).toBeLessThanOrEqual(0);
      const spills = await page.evaluate((w) => [...document.querySelectorAll<HTMLElement>('main *')]
        .filter((e) => e.offsetParent !== null && !e.closest('.lat-scroll, .lat-tbl, .sr-only') && e.getBoundingClientRect().right > w + 1)
        .map((e) => `${e.tagName}.${e.className}`), width);
      expect(spills, q).toEqual([]);
    }
  });
}

test('the 500-character wish is cut to one line in the grid, whole in its tooltip, and wrapped in full in the viewer and the one-wish view', async ({ page }) => {
  expect(WORST.longWish).toHaveLength(500);
  await page.goto(PAGE);
  const wish = page.locator('tr[data-wish="s01"] .lat-wish');
  expect(await wish.getAttribute('title')).toBe(WORST.longWish);
  const row = (await page.locator('tr[data-wish="s01"]').boundingBox())!;
  const second = (await page.locator('tr[data-wish="s02"]').boundingBox())!;
  // The long wish does not make its row taller than a row with a short one by more than the wish's own two lines.
  expect(row.height).toBeLessThan(second.height + 60);
  // The unbroken token stays inside its cell.
  const th = (await page.locator('tr[data-wish="s02"] .lat-rh').boundingBox())!;
  const tw = (await page.locator('tr[data-wish="s02"] .lat-wish').boundingBox())!;
  expect(tw.x + tw.width).toBeLessThanOrEqual(th.x + th.width + 1);

  await page.locator('a.lat-l[data-clip="s01-L-1"]').click();
  await expect(viewer(page)).toBeVisible();
  const box = (await viewer(page).boundingBox())!;
  const title = (await viewer(page).locator('[data-vtitle]').boundingBox())!;
  expect(title.x + title.width).toBeLessThanOrEqual(box.x + box.width + 1);
  expect(title.y + title.height).toBeLessThanOrEqual(box.y + box.height);
  await expect(viewer(page).locator('[data-vtitle]')).toContainText(WORST.longWish);
});

test('on a phone the long wish and the unbroken one wrap inside the view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`${PAGE}#s01-L-1`);
  await expect(page.locator('[data-pwish]')).toBeVisible();
  for (const id of ['s01', 's02']) {
    if (id === 's02') await page.locator('[data-step="1"]').click();
    await expect(page.locator('[data-pid]')).toHaveText(id);
    const r = (await page.locator('.lat-prow').boundingBox())!;
    expect(r.x + r.width).toBeLessThanOrEqual(320);
    for (const el of await page.locator('.lat-prow > *:visible').all()) { const b = (await el.boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(320); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const head = (await page.locator('.lat-phead').boundingBox())!;
    expect(head.x + head.width).toBeLessThanOrEqual(320);
  }
});

for (const width of [1440, 390] as const) test(`a clip with 14 events in one ninth: every pin is drawn, inside its frame, and none lies on another (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${PAGE}#${WORST.crowded}`);
  const view = width >= 960 ? viewer(page) : page.locator('[data-pstage]');
  await expect(view.locator('.lat-lists')).toBeVisible();
  const lists = view.locator('.lat-list');
  await expect(lists).toHaveCount(2);
  for (let i = 0; i < 2; i++) await expect(lists.nth(i).locator('li')).toHaveCount(WORST.crowdedCount);
  // Each frame carries the pins of the events on it (added: last, removed: first, altered: both).
  for (const [i, frame] of (await view.locator('.lat-frames figure').all()).entries()) {
    const f = (await frame.locator('.pins').boundingBox())!;
    const pins = await frame.locator('.pin').all();
    expect(pins.length, `frame ${i}`).toBeGreaterThan(0);
    const boxes = await Promise.all(pins.map((p) => p.boundingBox()));
    for (const b of boxes) {
      expect(b!.x).toBeGreaterThanOrEqual(f.x - 1);
      expect(b!.y).toBeGreaterThanOrEqual(f.y - 1);
      expect(b!.x + b!.width).toBeLessThanOrEqual(f.x + f.width + 1);
      expect(b!.y + b!.height).toBeLessThanOrEqual(f.y + f.height + 1);
    }
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
      const p = boxes[a]!, q = boxes[b]!;
      const apart = p.x + p.width <= q.x + 0.5 || q.x + q.width <= p.x + 0.5 || p.y + p.height <= q.y + 0.5 || q.y + q.height <= p.y + 0.5;
      expect(apart, `frame ${i}, pins ${a} and ${b}`).toBe(true);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (width >= 960) expect(await viewer(page).locator('[data-vbody]').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('a clip that will not load says "The clip didn\'t load." once, with Try again, in the viewer', async ({ page }) => {
  await page.goto(`${PAGE}#${WORST.missing.id}`);
  const err = viewer(page).locator('.clip-error');
  await expect(err).toBeVisible();
  await expect(err).toHaveText("The clip didn't load. Try again");
  await expect(err.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(viewer(page).locator('.clip-error:visible')).toHaveCount(1);
});

test('play the row with a missing clip: the others play, the missing one says so in its cell', async ({ page }) => {
  await page.goto(PAGE);
  const row = page.locator('tr[data-wish="s06"]');
  await row.locator('[data-play]').click();
  await expect(row.locator('.lat-err')).toHaveCount(1);
  await expect(row.locator('.lat-err')).toContainText("The clip didn't load.");
  await expect(row.locator('.lat-l.s1 video')).toHaveCount(4);
});

test('a row of zeros reads 0 in every cell, shows no pins, and says so in the viewer', async ({ page }) => {
  await page.goto(PAGE);
  const row = page.locator(`tr[data-wish="${WORST.zeroRow}"]`);
  const counts = await row.locator('.lat-c:not([data-arm="P02"]) .lat-l.s1 .lat-n').allTextContents();
  expect(counts).toEqual(Array(5).fill('0 unasked'));
  await row.locator('a.lat-l[data-clip$="L-1"]').click();
  await expect(viewer(page)).toBeVisible();
  await expect(viewer(page).locator('.pin')).toHaveCount(0);
  await expect(viewer(page).locator('.ev-none')).toHaveText(['Nothing added, removed or altered.', 'Nothing added, removed or altered.']);
});
