import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { World } from '@owd/engine/schema';

const world = JSON.parse(readFileSync(new URL('../public/world/world.json', import.meta.url), 'utf8')) as World;
const tab = (page: import('@playwright/test').Page) => page.locator('svg.tab-svg:visible');
const selectedId = (page: import('@playwright/test').Page) => page.locator('svg.tab-svg:visible [aria-pressed="true"]').getAttribute('data-node');

function watch(page: import('@playwright/test').Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return errors;
}

test('every wish is selectable by click, and the URL, the loop and the heading follow', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  for (const n of world.nodes) {
    await tab(page).locator(`[data-node="${n.id}"]`).click();
    expect(await selectedId(page)).toBe(n.id);
    await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText(n.wish.text);
    expect(new URL(page.url()).searchParams.get('w') ?? 'n010').toBe(n.id);
  }
  expect(errors).toEqual([]);
});

test('every wish is selectable by keyboard alone', async ({ page }) => {
  await page.goto('/');
  const key = async (...keys: string[]) => { for (const k of keys) await page.keyboard.press(k); };
  const cols = await tab(page).getAttribute('data-orientation');
  // Keys by orientation: a row walks with Left/Right and changes lane with Up/Down; a column swaps them.
  const [next, down, up] = cols === 'row' ? ['ArrowRight', 'ArrowDown', 'ArrowUp'] : ['ArrowDown', 'ArrowRight', 'ArrowLeft'];
  await tab(page).locator('[aria-pressed="true"]').focus();
  const pick = async (id: string) => {
    await key('Enter');
    expect(await selectedId(page), id).toBe(id);
  };
  await key('Home');
  await pick('n001');
  await key(next); await pick('n002');
  await key(next); await pick('n003');
  await key(next); await pick('n004');
  await key(next); await pick('n005');
  await key(down); await pick('n006');
  await key(up); await key(next); await pick('n007');
  await key(down); await pick('n008');
  await key(down); await pick('n009');
  await key(up, up); await key(next); await pick('n010');
  await key('Home'); await pick('n001');
  await key('End'); await pick('n010');
});

test('?plain=1 survives selection changes', async ({ page }) => {
  await page.goto('/?plain=1');
  await tab(page).locator('[data-node="n004"]').click();
  expect(new URL(page.url()).search).toBe('?plain=1&w=n004');
  await page.reload();
  expect(await selectedId(page)).toBe('n004');
});

test('the page never scrolls sideways, whichever wish is open', async ({ page }) => {
  await page.goto('/');
  for (const id of ['n010', 'n002', 'n006', 'n009']) {
    await tab(page).locator(`[data-node="${id}"]`).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test('Play the chain plays the trunk in order, and Escape stops it', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = watch(page);
  await page.goto('/');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
  const button = page.locator('[data-chain]');
  await expect(button).toHaveText('Play the chain');
  await button.click();
  await expect(button).toHaveText('Stop the chain');
  expect(await selectedId(page)).toBe('n001');
  await expect.poll(() => selectedId(page), { timeout: 30_000 }).toBe('n002');
  await page.keyboard.press('Escape');
  await expect(button).toHaveText('Play the chain');
  expect(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused))).toBe(true);
  expect(errors).toEqual([]);
});

test('on a phone, choosing a wish scrolls to it and the way back is offered', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the column tab is the phone layout');
  await page.goto('/');
  await tab(page).locator('[data-node="n002"]').click();
  await expect(page.locator('[data-player]')).toBeInViewport();
  await page.locator('.back').click();
  await expect(page.locator('#tab-h')).toBeInViewport();
});
