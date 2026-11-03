// break-ui on the page built from the worst-case world (`npm run e2e:worst`; playwright.worst.config.ts builds it with OWD_WORST=1
// into dist-worst/). The shipped build never contains this world.
import { expect, test } from '@playwright/test';

const widths = [1440, 1100, 1024, 768, 390, 320] as const;

for (const width of widths) {
  for (const w of ['n014', 'n016', 'n012', 'n001']) {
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
  await page.goto('/?w=n014');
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
  await pick('n014');
  // The arrow keys walk back to the start: the tab scrolls with the choice.
  await page.locator('svg.tab-svg--row [data-node="n014"]').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await pick('n001');
});

test('a wish near the 500-character cap is set a step smaller, in full', async ({ page }) => {
  await page.goto('/?w=n014');
  const h = page.locator('.wish-head [data-for="n014"] h2');
  await expect(h).toHaveClass(/is-long/);
  expect(await h.evaluate((e) => getComputedStyle(e).fontSize)).toBe('16px');
  await expect(page.locator('.wish-head [data-for="n010"] h2')).not.toHaveClass(/is-long/);
});

test('ten standing prices: two lines each, every one a control that selects its wish', async ({ page }) => {
  await page.goto('/?w=n014');
  const items = page.locator('[data-bill] [data-for="n014"] .standing li');
  await expect(items).toHaveCount(10);
  for (const li of await items.all()) expect((await li.boundingBox())!.height).toBeLessThanOrEqual(56);
  await items.nth(9).locator('.pick').click();
  await expect(page).toHaveURL(/w=n014/);
  await items.first().locator('.pick').click();
  await expect(page).toHaveURL(/w=n001/);
});

test('provenance says a task id was never recorded, and keeps a seven-digit credit count whole', async ({ page }) => {
  await page.goto('/?w=n014');
  const rows = page.locator('[data-provenance] [data-for="n014"] tr[data-lane="wished"]');
  await expect(rows.locator('td[data-label="Runway task id"]')).toHaveText('Not recorded');
  await page.goto('/?w=n013');
  await expect(page.locator('[data-provenance] [data-for="n013"] tr[data-lane="billed"] td[data-label="Credits"]')).toHaveText('1,180,000');
  await expect(page.locator('[data-bill] [data-for="n013"] [data-figure="credits"]')).toHaveText(/^\d{1,3}(,\d{3}){2}$/);
});

test('"taken from" words that are not in the wish are quoted beside it instead of marked', async ({ page }) => {
  await page.goto('/?w=n012');
  const taken = page.locator('[data-reading] [data-for="n012"] [data-taken]');
  await expect(taken.locator('mark')).toHaveCount(0);
  await expect(taken).toContainText('the words taken: “the hands of the station clock”');
});
