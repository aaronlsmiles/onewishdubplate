import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const world = JSON.parse(readFileSync(new URL('../public/world/world.json', import.meta.url), 'utf8'));
const atSeconds = (id: string): number => world.nodes.find((n: { id: string }) => n.id === id).arbiter.price.at_seconds;

async function ready(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
}
const times = (page: import('@playwright/test').Page) =>
  page.evaluate(() => [...document.querySelectorAll('video')].map((v) => v.currentTime));

test('both clips start at 0 together and the gold tick sits at price.at_seconds', async ({ page }) => {
  await ready(page);
  expect(await times(page)).toEqual([0, 0]);
  const geometry = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('[data-scrub]')!;
    const r = input.getBoundingClientRect();
    const t = document.querySelector('[data-tick]')!.getBoundingClientRect();
    return { left: r.left, width: r.width, tick: t.left + t.width / 2, max: Number(input.max) };
  });
  const thumb = 12;
  const expected = geometry.left + thumb / 2 + (atSeconds('n010') / geometry.max) * (geometry.width - thumb);
  expect(Math.abs(geometry.tick - expected)).toBeLessThan(1);
});

test('playing keeps the bill with the promise, fills the tick at the price and flashes that wish on the tab', async ({ page }) => {
  await ready(page);
  const taken = page.evaluate(() => new Promise<string>((res) => document.addEventListener('owd:price-taken', (e) => res((e as CustomEvent).detail.node), { once: true })));
  await page.locator('[data-play]').click();
  expect(await taken).toBe('n010');
  await expect(page.locator('[data-tick]')).toHaveClass(/is-taken/);
  const [a, b] = await times(page);
  expect(a).toBeGreaterThanOrEqual(atSeconds('n010') - 0.05);
  expect(Math.abs(a! - b!)).toBeLessThan(0.2);
  await page.locator('[data-play]').click(); // pause
  await expect(page.locator('[data-play]')).toHaveText('Play');
});

test('keys: Space plays and pauses, comma and full stop step a frame, Home restarts', async ({ page }) => {
  await ready(page);
  await page.locator('[data-play]').focus();
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('.');
  const [a] = await times(page);
  expect(a).toBeCloseTo(1 / 24, 1);
  await page.keyboard.press('.');
  await page.keyboard.press(',');
  expect((await times(page))[0]).toBeCloseTo(1 / 24, 1);
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('Pause');
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('Play');
  await page.keyboard.press('Home');
  expect(await times(page)).toEqual([0, 0]);
});

test('choosing another wish loads its pair at 0', async ({ page }) => {
  await ready(page);
  await page.locator('svg:visible [data-node="n003"]').click();
  await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('src', /n003-wished-final-0\.mp4$/);
  await expect(page.locator('video[data-clip="billed"]')).toHaveAttribute('src', /n003-billed-final-0\.mp4$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Light the trains\' lamps, for one night.' })).toBeVisible();
  expect(await times(page)).toEqual([0, 0]);
});
