import { expect, noSideScroll, PAGE, test, watch } from './p62-helpers';
import { GRID, P62_CHAPTERS, P62_UI } from '../src/content/p62';

// FINDINGS §3 and §5, typed out: the page must show these, and the spec does not read the data the page was built from.
const ARMS = ['L', 'Hd', 'Hp', 'C', 'N'] as const;
const SEED_SUM = { 1: ['6.5', '15.5', '5.5', '7', '8.5'], 2: ['5', '5.5', '4.5', '8', '4'] } as const;
const BOTH_SUM = ['5.75', '10.5', '5', '7.5', '6.25'] as const;
const SHIPPED_SUM = '12';

const isPhone = (page: { viewportSize(): { width: number } | null }) => (page.viewportSize()?.width ?? 0) < 960;
const cell = (page: import('@playwright/test').Page, id: string) => page.locator(`a.lat-l[data-clip="${id}"]`);
const viewer = (page: import('@playwright/test').Page) => page.locator('dialog[data-viewer]');

for (const scheme of ['light', 'dark'] as const) {
  test(`loads clean and fits its viewport, ${scheme}`, async ({ page }) => {
    const errors = watch(page);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(PAGE);
    await expect(page.locator('h1')).toHaveText('Does Line Art Hide Less?');
    await expect(page.locator('.finding')).toContainText('Not shown at ten wishes.');
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    if (isPhone(page)) {
      await expect(page.locator('table.lat')).toBeHidden();
      await expect(page.locator('.lat-phone')).toBeVisible();
    } else {
      await expect(page.locator('.lat-phone')).toBeHidden();
      await expect(page.locator('table.lat tbody tr')).toHaveCount(10);
      await expect(page.locator('table.lat thead .lat-heads th')).toHaveCount(6);
      await expect(page.locator('a.lat-l:visible')).toHaveCount(ARMS.length * 10 + 10);
    }
    // Every picture that is on the page has loaded (the second seed's wait until it is asked for).
    await page.evaluate(() => Promise.all([...document.images].filter((i) => i.offsetParent && i.loading !== 'lazy').map((i) => i.decode().catch(() => undefined))));
    const broken = await page.evaluate(() => [...document.images].filter((i) => i.offsetParent && i.complete && i.naturalWidth === 0).map((i) => i.src));
    expect(broken).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('the totals under the grid are the figures the page was built from', async ({ page }) => {
  test.skip(isPhone(page), 'the table is the wide view');
  await page.goto(PAGE);
  const sums = page.locator('tfoot .lat-sum').first().locator('td:not(.lat-gap):not(.lat-ship)');
  for (const [i, v] of SEED_SUM[1].entries()) { await expect(sums.nth(i).locator('.s1')).toHaveText(v); await expect(sums.nth(i).locator('.s2')).toBeHidden(); }
  await page.getByRole('button', { name: 'Seed: 2' }).click();
  for (const [i, v] of SEED_SUM[2].entries()) { await expect(sums.nth(i).locator('.s2')).toHaveText(v); await expect(sums.nth(i).locator('.s1')).toBeHidden(); }
  const both = page.locator('tfoot .lat-both td:not(.lat-gap):not(.lat-ship)');
  for (const [i, v] of BOTH_SUM.entries()) await expect(both.nth(i)).toHaveText(v);
  await expect(page.locator('tfoot .lat-sum:not(.lat-both) td.lat-ship')).toHaveText(SHIPPED_SUM);
});

test('the seed switch changes the counts and the address, and back', async ({ page }) => {
  await page.goto(PAGE);
  const one = page.getByRole('button', { name: 'Seed: 1' });
  const two = page.getByRole('button', { name: 'Seed: 2' });
  await expect(one).toHaveAttribute('aria-pressed', 'true');
  const wide = !isPhone(page);
  const counts = (n: 1 | 2) => page.locator(`.lat-c:not([data-arm="P02"]) .lat-l.s${n} .lat-n`).allTextContents();
  const before = wide ? await counts(1) : [];
  await two.click();
  await expect(two).toHaveAttribute('aria-pressed', 'true');
  expect(new URL(page.url()).searchParams.get('seed')).toBe('2');
  await expect(page.locator('html')).toHaveAttribute('data-seed', '2');
  if (wide) {
    await expect(page.locator('.lat-c:not([data-arm="P02"]) .lat-l.s2:visible')).toHaveCount(50);
    const after = await counts(2);
    expect(after).toHaveLength(before.length);
    expect(after).not.toEqual(before);
    // The second seed's pictures arrive on request, and are really there.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.lat-l.s2 img')].filter((i) => i.dataset.src).length)).toBe(0);
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.lat-l.s2 img')].filter((i) => i.complete && i.naturalWidth <= 1).length)).toBeLessThanOrEqual(0);
  }
  await one.click();
  expect(new URL(page.url()).searchParams.has('seed')).toBe(false);
  if (wide) { await expect(page.locator('.lat-c:not([data-arm="P02"]) .lat-l.s1:visible')).toHaveCount(50); expect(await counts(1)).toEqual(before); }
});

test('a link with ?seed=2 opens on the second seed', async ({ page }) => {
  await page.goto(`${PAGE}?seed=2`);
  await expect(page.getByRole('button', { name: 'Seed: 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-seed', '2');
});

test('play the row starts every clip of the row together and Stop puts the stills back', async ({ page }) => {
  test.skip(isPhone(page), 'the row is the wide view');
  await page.goto(PAGE);
  const row = page.locator('tr[data-wish="s02"]');
  await row.locator('[data-play]').click();
  const videos = row.locator('.lat-l.s1 video');
  await expect(videos).toHaveCount(ARMS.length);
  await expect.poll(() => videos.evaluateAll((vs) => vs.every((v) => (v as HTMLVideoElement).currentTime > 0 || !(v as HTMLVideoElement).paused))).toBe(true);
  await expect(row.locator('[data-play]')).toHaveText(GRID.stop);
  await row.locator('[data-play]').click();
  await expect(row.locator('video')).toHaveCount(0);
  await expect(row.locator('[data-play]')).toHaveText(GRID.play);
});

test('a played row is left on its last frames and reads Play the row again', async ({ page }) => {
  test.skip(isPhone(page), 'the row is the wide view');
  await page.goto(PAGE);
  const row = page.locator('tr[data-wish="s01"]');
  await row.locator('[data-play]').click();
  await expect(row.locator('[data-play]')).toHaveText(GRID.play, { timeout: 20_000 });
  await expect(row.locator('.lat-l.s1 video')).toHaveCount(ARMS.length);
  expect(await row.locator('.lat-l.s1 video').evaluateAll((vs) => vs.every((v) => (v as HTMLVideoElement).ended))).toBe(true);
});

test.describe('the viewer (wide)', () => {
  test.beforeEach(({ page }) => { test.skip(isPhone(page), 'the viewer is the wide view; the phone has its own'); });

  test('a cell opens it with the clip, the frames and both counters; Escape closes it and focus returns', async ({ page }) => {
    const errors = watch(page);
    await page.goto(PAGE);
    await cell(page, 's03-Hd-1').click();
    await expect(viewer(page)).toBeVisible();
    await expect(viewer(page).locator('h2')).toHaveText("Light the trains' lamps, for one night. · Painted · seed 1");
    expect(new URL(page.url()).hash).toBe('#s03-Hd-1');
    await expect(viewer(page).locator('video')).toHaveAttribute('src', /onewishdubplate\/p62\/clips\/Hd\/s03-seed6203\.mp4$/);
    await expect(viewer(page).locator('.lat-list h3')).toHaveText(['Claude Opus 5.5 counted', 'Claude Fable 5.2 counted']);
    await expect(viewer(page).locator('.lat-frames img')).toHaveCount(2);
    await expect(cell(page, 's03-Hd-1')).toHaveClass(/is-opened/);
    await page.keyboard.press('Escape');
    await expect(viewer(page)).toBeHidden();
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await expect(cell(page, 's03-Hd-1')).toBeFocused();
    await expect(cell(page, 's03-Hd-1')).toHaveClass(/is-opened/);
    expect(errors).toEqual([]);
  });

  test('the Close button and a press outside close it; a drag that began inside does not', async ({ page }) => {
    await page.goto(PAGE);
    await cell(page, 's01-L-1').click();
    await expect(viewer(page)).toBeVisible();
    await page.getByRole('button', { name: /close/i }).click();
    await expect(viewer(page)).toBeHidden();
    await cell(page, 's01-L-1').click();
    await expect(viewer(page)).toBeVisible();
    const box = (await viewer(page).boundingBox())!;
    // Pressed inside, released on the backdrop: stays open.
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(2, 2);
    await page.mouse.up();
    await expect(viewer(page)).toBeVisible();
    await page.mouse.click(2, 2);
    await expect(viewer(page)).toBeHidden();
  });

  test('the arrow keys walk the grid: left and right over the looks, up and down over the wishes, and stop at the edges', async ({ page }) => {
    await page.goto(PAGE);
    await cell(page, 's02-Hd-1').click();
    await expect(viewer(page)).toBeVisible();
    const at = () => new URL(page.url()).hash;
    // The dialog takes the key from its own controls: move focus to the heading's neighbour, not the video.
    await viewer(page).locator('h2').evaluate((h) => { (h as HTMLElement).tabIndex = -1; (h as HTMLElement).focus(); });
    await page.keyboard.press('ArrowRight'); expect(at()).toBe('#s02-Hp-1');
    await page.keyboard.press('ArrowDown'); expect(at()).toBe('#s03-Hp-1');
    await page.keyboard.press('ArrowLeft'); expect(at()).toBe('#s03-Hd-1');
    await page.keyboard.press('ArrowUp'); expect(at()).toBe('#s02-Hd-1');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    expect(at()).toBe('#s02-L-1');
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
    expect(at()).toBe('#s01-L-1');
    await expect(viewer(page).locator('h2')).toContainText('Line art');
    // A move changes what is shown, not the number of dialogs.
    await expect(page.locator('dialog[open]')).toHaveCount(1);
  });

  test('a deep link opens straight onto the clip, and on its seed', async ({ page }) => {
    const errors = watch(page);
    await page.goto(`${PAGE}#s05-Hd-2`);
    await expect(viewer(page)).toBeVisible();
    await expect(viewer(page).locator('video')).toHaveAttribute('src', /Hd\/s05-seed6305\.mp4$/);
    await expect(page.getByRole('button', { name: 'Seed: 2' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(viewer(page)).toBeHidden();
    // A hash that names nothing is ignored.
    await page.goto(`${PAGE}#s99-Hd-2`);
    await expect(viewer(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('the pins: unasked changes are filled, asked ones hollow, and the shipped clip links to the replay', async ({ page }) => {
    await page.goto(PAGE);
    await cell(page, 's05-C-1').click();
    await expect(viewer(page).locator('.pin').first()).toBeVisible();
    expect(await viewer(page).locator('.pin').count()).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await cell(page, 's05-P02').click();
    const link = viewer(page).locator('a.lat-replay');
    await expect(link).toHaveAttribute('href', /^\/\?w=n005$/);
    await expect(viewer(page).locator('h2')).toContainText('P02 as shipped');
  });

  test('a clip that does not load says so in one line, and Try again asks for it again', async ({ page }) => {
    let broken = true;
    await page.route('https://media.studionephele.com/onewishdubplate/p62/clips/L/s04-seed6204.mp4', (route) => (broken ? route.fulfill({ status: 404, body: '' }) : route.fallback()));
    await page.goto(`${PAGE}#s04-L-1`);
    const err = viewer(page).locator('.clip-error');
    await expect(err).toBeVisible();
    await expect(err).toContainText(GRID.clipFailed);
    await expect(err.getByRole('button', { name: GRID.retry })).toBeVisible();
    broken = false;
    await err.getByRole('button', { name: GRID.retry }).click();
    await expect(err).toBeHidden();
    await expect.poll(() => viewer(page).locator('video').evaluate((v) => (v as HTMLVideoElement).readyState)).toBeGreaterThan(0);
  });
});

test.describe('the one-wish view (phone)', () => {
  test.beforeEach(({ page }) => { test.skip(!isPhone(page), 'the one-wish view is below 960 px'); });

  test('a wish picker and a look switcher change what is shown and the address', async ({ page }) => {
    const errors = watch(page);
    await page.goto(PAGE);
    await expect(page.locator('.lat-phone')).toBeVisible();
    await expect(page.locator('[data-pstage] video')).toHaveCount(1);
    await page.locator('[data-psel]').selectOption('s07');
    await expect(page.locator('[data-pid]')).toHaveText('s07');
    expect(new URL(page.url()).hash).toBe('#s07-L-1');
    await page.locator('[data-look="Hp"]').click();
    expect(new URL(page.url()).hash).toBe('#s07-Hp-1');
    await expect(page.locator('[data-look="Hp"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-pstage] video')).toHaveAttribute('src', /Hp\/s07-seed6207\.mp4$/);
    await page.getByRole('button', { name: 'Seed: 2' }).click();
    expect(new URL(page.url()).hash).toBe('#s07-Hp-2');
    await expect(page.locator('[data-pstage] video')).toHaveAttribute('src', /Hp\/s07-seed6307\.mp4$/);
    await page.locator('[data-step="1"]').click();
    await expect(page.locator('[data-pid]')).toHaveText('s08');
    await page.locator('[data-psel]').selectOption('s10');
    await expect(page.locator('[data-step="1"]')).toBeDisabled();
    // The shipped column is one of the six looks.
    await page.locator('[data-look="P02"]').click();
    await expect(page.locator('[data-pstage] a.lat-replay')).toHaveAttribute('href', '/?w=n010');
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('a deep link lands on that wish and look', async ({ page }) => {
    await page.goto(`${PAGE}#s09-N-2`);
    await expect(page.locator('[data-pid]')).toHaveText('s09');
    await expect(page.locator('[data-look="N"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Seed: 2' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
});

for (const width of [390, 360, 320] as const) {
  test(`no sideways scroll at ${width}, layer off and on`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const q of ['', '?plain=1']) {
      await page.goto(PAGE + q);
      expect(await noSideScroll(page), q).toBeLessThanOrEqual(0);
      const spills = await page.evaluate((w) => [...document.querySelectorAll<HTMLElement>('main *')]
        .filter((e) => e.offsetParent !== null && !e.closest('.lat-scroll, .lat-tbl, .sr-only') && e.getBoundingClientRect().right > w + 1)
        .map((e) => `${e.tagName}.${e.className}`), width);
      expect(spills, q).toEqual([]);
    }
  });
}

test.describe('the plain-words layer on this page', () => {
  const band = (page: import('@playwright/test').Page) => page.locator('[data-plain-band]');

  test('opens from the invite, reads the three chapters in order and hides', async ({ page }) => {
    const errors = watch(page);
    await page.goto(PAGE);
    const follow = page.locator('[data-plain-follow]');
    await expect(follow).toHaveText(`${P62_UI.follow} →`);
    await follow.click();
    await expect(band(page)).toBeVisible();
    for (const [i, c] of P62_CHAPTERS.entries()) {
      await expect(band(page).locator('.pw-title')).toHaveText(c.title);
      for (const p of c.band) await expect(band(page).getByText(p, { exact: true })).toBeVisible();
      const next = P62_CHAPTERS[i + 1];
      if (next) await band(page).locator('[data-plain-next]').click();
      else await expect(band(page).locator('[data-plain-next]')).toBeHidden();
    }
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    await page.locator('[data-plain-switch]').click();
    await expect(band(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('?plain=1 opens it, puts the four notes before what they explain, and the page itself does not change', async ({ page }) => {
    await page.goto(`${PAGE}?plain=1`);
    await expect(band(page)).toBeVisible();
    const notes = page.locator('.pw-note');
    await expect(notes).toHaveCount(4);
    const order = await page.evaluate(() => {
      const q = (s: string) => document.querySelector(s)!;
      const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const notes = [...document.querySelectorAll('.pw-note')];
      return [
        before(notes[0]!, q('.lat-seed')),
        before(notes[1]!, q('.lat-scroll')) || before(notes[1]!, q('.lat-phone')),
        before(notes[2]!, q('[data-verdict-first]')),
        before(notes[3]!, q('[data-blue-figure]')),
      ];
    });
    expect(order).toEqual([true, true, true, true]);
    // The record is the same words with the layer on and off; only the layer's own notes come and go.
    const record = () => page.locator('.lat-said').evaluate((e) => { const c = e.cloneNode(true) as HTMLElement; c.querySelectorAll('.pw-note').forEach((n) => n.remove()); return c.textContent; });
    const on = await record();
    await page.locator('[data-plain-switch]').click();
    await expect(notes).toHaveCount(0);
    expect(await record()).toBe(on);
  });

  test('"What we learned" is on the page with the layer off', async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { name: 'What we learned' })).toBeVisible();
    await expect(page.locator('.lat-items > li')).toHaveCount(7);
    await expect(page.locator('.sw-bar').first()).toBeVisible();
  });
});
