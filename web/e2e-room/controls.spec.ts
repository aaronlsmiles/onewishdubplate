// Every control on /room (Phase 7.2): the tab by click and keys, the player (play, scrub, frame keys), "See the newest", Play the chain, the theme toggle,
// and the plain-words layer (invite, switch, band, the notes including the one at the wishbox). The wishbox itself is flow.spec.ts. One room, no wishes made.
import { expect, noSideScroll, selectedId, tab, test, tiles, url, violations, watch } from './helpers';
import { NOTES, UI } from '../src/content/plainwords';

const ready = (page: import('@playwright/test').Page) => page.waitForFunction(() => [...document.querySelectorAll('video[src]')].every((v) => (v as HTMLVideoElement).readyState >= 1), null, { timeout: 30_000 });

test('the tab by click, and the wish it opens, in a clean console', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('twelve'));
  for (const id of ['v002', 'v008', 'v010', 'n010']) {
    await tab(page).locator(`[data-node="${id}"]`).click();
    expect(await selectedId(page)).toBe(id);
    // The page's own first wish keeps a bare address; any other is named in it.
    expect(new URL(page.url()).searchParams.get('w')).toBe(id === 'n010' ? null : id);
    expect(await noSideScroll(page)).toBe(true);
  }
  await expect(tiles(page)).toHaveCount(12);
  expect(await violations(page)).toEqual([]);
  expect(w.problems).toEqual([]);
});

test('the player: play and pause, scrub, and the frame keys step the clips', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('twelve', '/room?w=v002'));
  await ready(page);
  const range = page.locator('[data-scrub]');
  await expect(page.locator('[data-play]')).toBeVisible();
  await page.locator('[data-play]').click();
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('video[src]')].some((v) => !(v as HTMLVideoElement).paused))).toBe(true);
  await page.locator('[data-play]').click();
  expect(await page.evaluate(() => [...document.querySelectorAll('video[src]')].every((v) => (v as HTMLVideoElement).paused))).toBe(true);
  // Scrub: the range moves the clips and the readout follows.
  await range.focus();
  await range.evaluate((e) => { (e as HTMLInputElement).value = '1.5'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('[data-time]')).toContainText('1.5 s');
  // Frame keys: full stop steps on, comma steps back, Home returns to the start.
  await page.keyboard.press('.');
  const after = Number(await range.inputValue());
  expect(after).toBeGreaterThan(1.5);
  await page.keyboard.press(',');
  expect(Number(await range.inputValue())).toBeLessThan(after);
  await page.keyboard.press('Home');
  expect(Number(await range.inputValue())).toBe(0);
  expect(w.problems).toEqual([]);
});

test('"See the newest" selects the lane\'s newest ready wish in place', async ({ page }) => {
  await page.goto(url('twelve'));
  const newest = page.locator('[data-lane-line] a[data-select]');
  await expect(newest).toHaveText('See the newest, v11');
  await newest.click();
  expect(await selectedId(page)).toBe('v011');
});

test('Play the chain starts on the first wish, stops when pressed again, and Escape stops it too', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('twelve'));
  await ready(page);
  const button = page.locator('[data-chain]');
  await expect(button).toHaveText('Play the chain');
  await button.click();
  await expect(button).toHaveText(/^Stop the chain · 1 of \d+$/);
  expect(await selectedId(page)).toBe('n001');
  await button.click();
  await expect(button).toHaveText('Play the chain');
  await button.click();
  await expect(button).toHaveText(/^Stop the chain/);
  await page.keyboard.press('Escape');
  await expect(button).toHaveText('Play the chain');
  expect(w.problems).toEqual([]);
});

test('the theme toggle cycles light and dark', async ({ page }) => {
  await page.goto(url('twelve'));
  const toggle = page.locator('[data-theme-toggle]');
  await expect(toggle).toHaveAccessibleName(/^Theme: (system|light|dark)$/);
  const seen = new Set<string>();
  for (let i = 0; i < 3; i++) { await toggle.click(); seen.add((await page.locator('html').getAttribute('data-theme')) ?? 'system'); }
  expect(seen.has('light') && seen.has('dark')).toBe(true);
});

test('the plain-words layer: the invite opens the band, the notes sit at the wishbox, and the switch hides it', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('twelve'));
  const band = page.locator('[data-plain-band]');
  await expect(page.locator('[data-plain-invite]')).toBeVisible();
  await expect(band).toHaveCount(0);
  await page.locator('[data-plain-follow]').click();
  await expect(band).toBeVisible();
  await expect(page.locator('[data-plain-switch]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-plain-invite]')).toBeHidden();
  // The notes, the wishbox's among them, each before the thing it explains.
  for (const id of Object.keys(NOTES)) await expect(page.locator(`[data-note="${id}"]`)).toBeVisible();
  const before = await page.evaluate(() => {
    const a = document.querySelector('[data-note="wish"]'), b = document.querySelector('#wb-text');
    return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(before).toBe(true);
  await expect(page.locator('[data-note="wish"]')).toContainText('Here you can make a wish of your own.');
  expect(await noSideScroll(page)).toBe(true);
  // Next walks the chapters; the switch turns the layer off and the notes go.
  await band.locator('[data-plain-next]').click();
  await expect(band).toHaveAccessibleName(new RegExp(`^${UI.label} · 2 of`));
  await page.locator('[data-plain-switch]').click();
  await expect(band).toHaveCount(0);
  await expect(page.locator('[data-note="wish"]')).toHaveCount(0);
  await expect(page.locator('[data-plain-invite]')).toBeVisible();
  expect(await violations(page)).toEqual([]);
  expect(w.problems).toEqual([]);
});
