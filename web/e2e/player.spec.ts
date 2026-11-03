import type { Page } from '@playwright/test';
import { expect, test, world } from './helpers';

const FRAME = 1 / 24;
const atSeconds = (id: string): number => world.nodes.find((n) => n.id === id)!.arbiter.price.at_seconds;

async function ready(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
}
const times = (page: Page) => page.evaluate(() => [...document.querySelectorAll('video')].map((v) => v.currentTime));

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
  // Watch for the flash class on n010's price line, and for the event.
  await page.evaluate(() => {
    (window as unknown as { flashed: boolean }).flashed = false;
    for (const el of document.querySelectorAll('path.price[data-price-of="n010"]')) {
      new MutationObserver(() => { if ((el as Element).classList.contains('is-flash')) (window as unknown as { flashed: boolean }).flashed = true; }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });
  const taken = page.evaluate(() => new Promise<string>((res) => document.addEventListener('owd:price-taken', (e) => res((e as CustomEvent).detail.node), { once: true })));
  await page.locator('[data-play]').click();
  expect(await taken).toBe('n010');
  await expect(page.locator('[data-tick]')).toHaveClass(/is-taken/);
  await expect.poll(() => page.evaluate(() => (window as unknown as { flashed: boolean }).flashed)).toBe(true);
  // The bill follows the promise to within a frame (plus a little for the two decoders being read at different instants).
  for (let i = 0; i < 3; i += 1) {
    const [a, b] = await times(page);
    expect(Math.abs(a! - b!)).toBeLessThanOrEqual(FRAME + 0.02);
    await page.waitForTimeout(250);
  }
  const [a] = await times(page);
  expect(a).toBeGreaterThanOrEqual(atSeconds('n010') - 0.05);
  await page.locator('[data-play]').click(); // pause
  await expect(page.locator('[data-play]')).toHaveText('Play');
});

test('keys act inside the player only: comma and full stop step a frame, Space plays and pauses, Home restarts', async ({ page }) => {
  await ready(page);
  // Focus elsewhere: Space does not play, and the page keeps it.
  await page.locator('h1').evaluate((el) => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus(); });
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('Play');
  await page.keyboard.press('.');
  expect(await times(page)).toEqual([0, 0]);
  // Focus inside the player.
  await page.locator('.wish-head h2:visible').evaluate((el) => { el.setAttribute('tabindex', '-1'); (el as HTMLElement).focus(); });
  await page.keyboard.press('.');
  expect((await times(page))[0]).toBeCloseTo(FRAME, 3);
  await page.keyboard.press('.');
  await page.keyboard.press(',');
  expect((await times(page))[0]).toBeCloseTo(FRAME, 3);
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('Pause');
  await page.keyboard.press('Space');
  await expect(page.locator('[data-play]')).toHaveText('Play');
  await page.keyboard.press('Home');
  expect(await times(page)).toEqual([0, 0]);
  // The range input carries the position for assistive technology, and the readout is not a live region.
  await expect(page.locator('[data-scrub]')).toHaveAttribute('aria-valuetext', /^0\.0 s of \d\.\d s$/);
  expect(await page.locator('[data-time]').evaluate((el) => el.tagName)).toBe('SPAN');
});

test('choosing another wish loads its pair at 0', async ({ page }) => {
  await ready(page);
  await page.locator('svg.tab-svg:visible [data-node="n003"]').click();
  await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('src', /n003-wished-final-0\.mp4$/);
  await expect(page.locator('video[data-clip="billed"]')).toHaveAttribute('src', /n003-billed-final-0\.mp4$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Light the trains\' lamps, for one night.' })).toBeVisible();
  expect(await times(page)).toEqual([0, 0]);
});

test('a clip that will not load says so with a Try again button, and Play is off until it works', async ({ page }) => {
  const abort = (r: import('@playwright/test').Route) => r.abort();
  await page.route('https://media.studionephele.com/**', abort);
  await page.goto('/');
  await expect(page.locator('[data-error]')).toBeVisible();
  await expect(page.locator('[data-error]')).toContainText("The films didn't load.");
  await expect(page.locator('[data-play]')).toBeDisabled();
  // The network comes back: Try again reloads the current wish's clips and clears the line.
  await page.unroute('https://media.studionephele.com/**', abort);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-error]')).toBeHidden();
  await expect(page.locator('[data-play]')).toBeEnabled();
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
});

test('the range\'s aria-valuetext is updated on input and while paused, not during playback', async ({ page }) => {
  await ready(page);
  const range = page.locator('[data-scrub]');
  await page.locator('[data-play]').click();
  const during = await range.getAttribute('aria-valuetext');
  const shown = await page.locator('[data-time]').textContent();
  await page.waitForTimeout(800);
  expect(await range.getAttribute('aria-valuetext')).toBe(during); // frozen while it plays...
  expect(await page.locator('[data-time]').textContent()).not.toBe(shown); // ...though the visible readout moves
  await page.locator('[data-play]').click(); // pause
  expect(await range.getAttribute('aria-valuetext')).toBe(await page.locator('[data-time]').textContent());
  await range.focus();
  await page.keyboard.press('ArrowRight'); // input
  expect(await range.getAttribute('aria-valuetext')).toBe(await page.locator('[data-time]').textContent());
});

test('a link to a wish sets the gold tick and its note before the player\'s script runs', async ({ page }) => {
  await page.route('**/_astro/**', (r) => (r.request().url().endsWith('.js') ? r.abort() : r.continue()));
  const other = world.nodes.find((n) => n.arbiter.price.at_seconds !== atSeconds('n010'))!;
  await page.goto(`/?w=${other.id}`);
  const at = other.arbiter.price.at_seconds;
  expect(Number(await page.locator('[data-scrub-wrap]').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--f')))).toBeCloseTo(at / 5, 5);
  await expect(page.locator('[data-tick-note]')).toHaveText(`The gold mark is where the price takes hold, at ${at.toFixed(1)} s.`);
});

test.describe('without script', () => {
  test.use({ javaScriptEnabled: false });
  test('the clips keep their native controls and the scripted controls stay hidden', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('controls', '');
    await expect(page.locator('video[data-clip="billed"]')).toHaveAttribute('controls', '');
    for (const sel of ['[data-play]', '[data-scrub]', '[data-scrub-wrap]', '[data-tick-wrap]', '[data-time]', '[data-keys-note]']) await expect(page.locator(sel)).toBeHidden();
  });
});

test('the price line\'s flash class comes off on a timer, so reduced motion (no animationend) never leaves it set', async ({ page }) => {
  await page.goto('/');
  // n010's price is drawn on every lane that carries it (the trunk, and Room after n010): each one flashes.
  const lines = page.locator('svg.tab-svg:visible path.price[data-price-of="n010"]');
  await expect(lines).not.toHaveCount(0);
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('owd:price-taken', { detail: { node: 'n010' } })); });
  for (const line of await lines.all()) await expect(line).toHaveClass(/is-flash/);
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('owd:price-taken', { detail: { node: 'n010' } })); }); // a second one restarts, never stacks
  for (const line of await lines.all()) await expect(line).toHaveClass(/is-flash/);
  for (const line of await lines.all()) await expect(line).not.toHaveClass(/is-flash/, { timeout: 1500 });
});
