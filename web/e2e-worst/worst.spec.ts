// break-ui on the page built from the worst-case world (`npm run e2e:worst`; playwright.worst.config.ts builds it with OWD_WORST=1
// into dist-worst/). The shipped build never contains this world.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { worstIdsAfter } from '../test/worst/ids';

// The worst world's own wishes are numbered after the real world's (test/worst/ids.ts).
const ids = worstIdsAfter(JSON.parse(readFileSync(new URL('../src/data/world.json', import.meta.url), 'utf8')));
const { last, longFork, clock, signal } = ids;

const widths = [1440, 1100, 1024, 768, 390, 320] as const;

for (const width of widths) {
  for (const w of [last, longFork, clock, 'n001']) {
    test(`no sideways scroll and nothing escapes its card (${width}, ${w})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/?w=${w}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      // Every visible panel's content stays inside it.
      const spills = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.panel, .player')].flatMap((p) => {
          const box = p.getBoundingClientRect();
          return [...p.querySelectorAll<HTMLElement>('*')]
            .filter((e) => e.offsetParent !== null && e.getClientRects().length > 0 && !e.closest('.sr-only'))
            .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); })
            .map((e) => `${p.className} > ${e.tagName}.${e.className}`);
        }),
      );
      expect(spills).toEqual([]);
    });
  }
}

test('a long trunk is never scaled below 85% in the row tab, scrolls sideways, and keeps the chosen wish in view', async ({ page }) => {
  await page.goto(`/?w=${last}`);
  const svg = page.locator('svg.tab-svg--row');
  const drawn = Number(await svg.getAttribute('width'));
  const shown = (await svg.boundingBox())!.width;
  expect(shown / drawn).toBeGreaterThanOrEqual(0.85 - 0.005);
  const pane = (await page.locator('.tab-draw').boundingBox())!;
  const pick = async (id: string) => {
    const box = (await page.locator(`svg.tab-svg--row [data-node="${id}"] .frame`).boundingBox())!;
    expect(box.x, id).toBeGreaterThanOrEqual(pane.x - 1);
    expect(box.x + box.width, id).toBeLessThanOrEqual(pane.x + pane.width + 1);
  };
  await pick(last);
  // The arrow keys walk back to the start: the tab scrolls with the choice.
  await page.locator(`svg.tab-svg--row [data-node="${last}"]`).focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await pick('n001');
});

test('a wish near the 500-character cap is set a step smaller, in full', async ({ page }) => {
  await page.goto(`/?w=${last}`);
  const h = page.locator(`.wish-head [data-for="${last}"] h2`);
  await expect(h).toHaveClass(/is-long/);
  expect(await h.evaluate((e) => getComputedStyle(e).fontSize)).toBe('16px');
  await expect(page.locator('.wish-head [data-for="n010"] h2')).not.toHaveClass(/is-long/);
});

test('ten standing prices: two lines each, every one a control that selects its wish', async ({ page }) => {
  await page.goto(`/?w=${last}`);
  const items = page.locator(`[data-bill] [data-for="${last}"] .standing li`);
  await expect(items).toHaveCount(10);
  for (const li of await items.all()) expect((await li.boundingBox())!.height).toBeLessThanOrEqual(56);
  await items.nth(9).locator('.pick').click();
  await expect(page).toHaveURL(new RegExp(`w=${last}`));
  await items.first().locator('.pick').click();
  await expect(page).toHaveURL(/w=n001/);
});

test('provenance says a task id was never recorded, and keeps a seven-digit credit count whole', async ({ page }) => {
  await page.goto(`/?w=${last}`);
  const rows = page.locator(`[data-provenance] [data-for="${last}"] tr[data-lane="wished"]`);
  await expect(rows.locator('td[data-label="Runway task id"]')).toHaveText('Not recorded');
  await page.goto(`/?w=${signal}`);
  await expect(page.locator(`[data-provenance] [data-for="${signal}"] tr[data-lane="billed"] td[data-label="Credits"]`)).toHaveText('1,180,000');
  await expect(page.locator(`[data-bill] [data-for="${signal}"] [data-figure="credits"]`)).toHaveText(/^\d{1,3}(,\d{3}){2}$/);
});

test('"taken from" words that are not in the wish are quoted beside it instead of marked', async ({ page }) => {
  await page.goto(`/?w=${clock}`);
  const taken = page.locator(`[data-reading] [data-for="${clock}"] [data-taken]`);
  await expect(taken.locator('mark')).toHaveCount(0);
  await expect(taken).toContainText('the words taken: “the hands of the station clock”');
});

test('six lanes: the drawing stops at 440 px and scrolls inside itself, the player stays under 800 px, and the selected wish stays in view (decision 3, Phase 7)', async ({ page }) => {
  for (const w of [last, longFork, clock, signal, 'n001']) {
    await page.goto(`/?w=${w}`);
    const draw = page.locator('.tab-draw');
    const pane = (await draw.boundingBox())!;
    expect(pane.height).toBeLessThanOrEqual(440 + 1);
    expect((await page.locator('[data-player]').boundingBox())!.y, `player top at ${w}`).toBeLessThan(800);
    const box = (await page.locator(`svg.tab-svg--row [data-node="${w}"] .frame`).boundingBox())!;
    expect(box.y, w).toBeGreaterThanOrEqual(pane.y - 1);
    expect(box.y + box.height, w).toBeLessThanOrEqual(pane.y + pane.height + 1);
  }
});
