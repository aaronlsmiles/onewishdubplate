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
    await expect(viewer(page).locator('[data-vtitle]')).toHaveText("Light the trains' lamps, for one night. · Painted · seed 1");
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
    await viewer(page).locator('[data-vtitle]').evaluate((h) => { (h as HTMLElement).tabIndex = -1; (h as HTMLElement).focus(); });
    await page.keyboard.press('ArrowRight'); expect(at()).toBe('#s02-Hp-1');
    await page.keyboard.press('ArrowDown'); expect(at()).toBe('#s03-Hp-1');
    await page.keyboard.press('ArrowLeft'); expect(at()).toBe('#s03-Hd-1');
    await page.keyboard.press('ArrowUp'); expect(at()).toBe('#s02-Hd-1');
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    expect(at()).toBe('#s02-L-1');
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
    expect(at()).toBe('#s01-L-1');
    await expect(viewer(page).locator('[data-vtitle]')).toContainText('Line art');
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
    await expect(viewer(page).locator('[data-vtitle]')).toContainText('P02 as shipped');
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
    for (let i = 0; i < 6; i++) await page.locator('[data-step="1"]').click();
    await expect(page.locator('[data-pid]')).toHaveText('s07');
    expect(new URL(page.url()).hash).toBe('#s07-L-1');
    await page.locator('[data-look="Hp"]').click();
    expect(new URL(page.url()).hash).toBe('#s07-Hp-1');
    await expect(page.locator('[data-look="Hp"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-pstage] video')).toHaveAttribute('src', /Hp\/s07-seed6207\.mp4$/);
    await page.getByRole('button', { name: 'Seed: 2' }).click();
    await expect.poll(() => new URL(page.url()).hash).toBe('#s07-Hp-2');
    await expect(page.locator('[data-pstage] video')).toHaveAttribute('src', /Hp\/s07-seed6307\.mp4$/);
    await page.locator('[data-step="1"]').click();
    await expect(page.locator('[data-pid]')).toHaveText('s08');
    for (let i = 0; i < 2; i++) await page.locator('[data-step="1"]').click();
    await expect(page.locator('[data-pid]')).toHaveText('s10');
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
      const n = (id: string) => document.querySelector(`.pw-note[data-note="${id}"]`)!;
      const notes = [n('seed'), n('top'), n('verdict'), n('blue')];
      return [
        before(notes[0]!, q('.lat-bar')) || before(notes[0]!, q('.lat-prow')),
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
    await expect(page.locator('.lat-items li')).toHaveCount(7);
    await expect(page.locator('.sw-bar').first()).toBeVisible();
  });
});

// ---- The critique round: the seed bar, the sticky phone row, the figure and the tables --------------------------------------------------

const STRIP = [
  'Line art 6.5 · Painted 15.5 · Photographic 5.5 · Guides 7 · Scrambled 8.5',
  'Line art 5 · Painted 5.5 · Photographic 4.5 · Guides 8 · Scrambled 4',
];

test('the seed bar sticks at the top of the grid while it is in view, and its totals follow the switch', async ({ page }) => {
  test.skip(isPhone(page), 'the seed bar is the wide view; the phone has its own sticky row');
  await page.goto(PAGE);
  const bar = page.locator('.lat-bar');
  const strip = page.locator('[data-strip]');
  await expect(strip).toHaveAttribute('aria-live', 'polite');
  if ((page.viewportSize()?.width ?? 0) >= 1100) {
    await expect(strip).toHaveText(STRIP[0]!);
    await page.getByRole('button', { name: 'Seed: 2' }).click();
    await expect(strip).toHaveText(STRIP[1]!);
    await page.getByRole('button', { name: 'Seed: 1' }).click();
    await expect(strip).toHaveText(STRIP[0]!);
  }
  await page.locator('tr[data-wish="s06"]').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 300));
  expect((await bar.boundingBox())!.y).toBeLessThanOrEqual(1);
  expect(await bar.evaluate((e) => getComputedStyle(e).position)).toBe('sticky');
  expect(await bar.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  await expect(bar.getByRole('button', { name: 'Seed: 2' })).toBeVisible();
  // Past the grid it lets go.
  await page.locator('.lat-said').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 1400));
  await expect(bar).not.toBeInViewport();
});

test('the totals row names the seed and follows the switch', async ({ page }) => {
  test.skip(isPhone(page), 'the table is the wide view');
  await page.goto(PAGE);
  const label = page.locator('tfoot .lat-sum:not(.lat-both) th .lat-stack');
  await expect(label.locator('.s1')).toHaveText('Unasked, seed 1');
  await page.getByRole('button', { name: 'Seed: 2' }).click();
  await expect(label.locator('.s2')).toHaveText('Unasked, seed 2');
  await expect(label.locator('.s1')).toBeHidden();
});

test('"What we learned ↓" in the title row goes to the section', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('link', { name: 'What we learned ↓' }).click();
  expect(new URL(page.url()).hash).toBe('#learned');
  await expect(page.locator('#learned')).toBeInViewport();
});

test('the footer reaches the line art test from the replay, and marks it current on its own page', async ({ page }) => {
  await page.goto('/');
  await page.locator('footer').getByRole('link', { name: 'Line art test' }).click();
  await expect(page).toHaveURL(/\/does-line-art-hide-less$/);
  await expect(page.locator('footer').getByRole('link', { name: 'Line art test' })).toHaveAttribute('aria-current', 'page');
});

test.describe('the viewer at 1100 and up', () => {
  test.beforeEach(({ page }) => { test.skip((page.viewportSize()?.width ?? 0) < 1100, 'the two-column viewer is 1100 and up'); });

  test('the two lists sit in the right column from the top, beside the clip, with the frames under the clip', async ({ page }) => {
    await page.goto(`${PAGE}#s03-Hd-1`);
    await expect(viewer(page)).toBeVisible();
    const box = async (sel: string) => (await viewer(page).locator(sel).first().boundingBox())!;
    const clip = await box('.lat-vid video');
    const lists = await box('.lat-lists');
    const frames = await box('.lat-frames');
    expect(lists.x).toBeGreaterThanOrEqual(clip.x + clip.width);
    expect(Math.abs(lists.y - clip.y)).toBeLessThanOrEqual(2);
    expect(frames.y).toBeGreaterThanOrEqual(clip.y + clip.height);
    expect(frames.x + frames.width).toBeLessThanOrEqual(lists.x + 1);
    // Nothing is cut off on a 900 px window.
    const body = viewer(page).locator('[data-vbody]');
    expect(await body.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  });
});

test.describe('the one-wish view, sticky row and looks', () => {
  test.beforeEach(({ page }) => { test.skip(!isPhone(page), 'the one-wish view is below 960 px'); });

  test('the wish and seed row stays at the top as the page scrolls, with no picker', async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.locator('select')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, document.querySelector('.lat-looks')!.getBoundingClientRect().top + scrollY + 200));
    const row = page.locator('.lat-prow');
    expect((await row.boundingBox())!.y).toBeLessThanOrEqual(1);
    await expect(row.getByRole('button', { name: 'Seed: 2' })).toBeVisible();
    await row.locator('[data-step="1"]').click();
    await expect(row.locator('[data-pid]')).toHaveText('s02');
    for (const b of await page.locator('.lat-prow button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  });

  test('each of the six looks carries its last frame and count, follows the wish and the seed, and is 44 px tall at least', async ({ page }) => {
    await page.goto(PAGE);
    const looks = page.locator('.lat-looks button');
    await expect(looks).toHaveCount(6);
    for (const b of await looks.all()) {
      expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(b.locator('img')).toBeVisible();
      await expect(b.locator('.lat-lcount')).toHaveText(/^\d(\.5)? unasked$/);
    }
    // Two rows of three at 390.
    if ((page.viewportSize()?.width ?? 0) === 390) {
      const ys = await Promise.all((await looks.all()).map(async (b) => Math.round((await b.boundingBox())!.y)));
      expect(new Set(ys).size).toBe(2);
    }
    await expect(looks.nth(1).locator('img')).toHaveAttribute('src', /\/p62\/Hd\/s01-s1-last-384\.webp$/);
    await expect(looks.nth(1).locator('.lat-lcount')).toHaveText('0 unasked');
    await page.locator('[data-step="1"]').click();
    await expect(looks.nth(1).locator('img')).toHaveAttribute('src', /\/p62\/Hd\/s02-s1-last-384\.webp$/);
    await expect(looks.nth(1).locator('.lat-lcount')).toHaveText('3.5 unasked');
    await page.getByRole('button', { name: 'Seed: 2' }).click();
    await expect(looks.nth(1).locator('img')).toHaveAttribute('src', /\/p62\/Hd\/s02-s2-last-384\.webp$/);
    await looks.nth(5).click();
    await expect(page.locator('[data-pstage] a.lat-replay')).toHaveAttribute('href', '/?w=n002');
    // The first frame is shown once, pinned under the clip, not also as a thumbnail above it.
    await expect(page.locator('[data-pstage] .lat-frame')).toHaveCount(2);
    await expect(page.locator('[data-pstage] .lat-thumb')).toHaveCount(0);
  });

  test('in "What we learned" the seed-swing figure comes straight after item 2', async ({ page }) => {
    await page.goto(PAGE);
    const y = (sel: string) => page.locator(sel).first().evaluate((e) => e.getBoundingClientRect().top + scrollY);
    const two = await page.locator('.lat-items li').nth(1).evaluate((e) => e.getBoundingClientRect().bottom + scrollY);
    const fig = await y('.lat-swing');
    const three = await page.locator('.lat-items li').nth(2).evaluate((e) => e.getBoundingClientRect().top + scrollY);
    expect(fig).toBeGreaterThanOrEqual(two);
    expect(fig).toBeLessThan(three);
  });
});

test.describe('the verdict tables restack at 640 and below', () => {
  test('each row is a block: the comparison, then label and value pairs; nothing scrolls sideways', async ({ page }) => {
    await page.goto(PAGE);
    await page.locator('.lat-m2 summary').click();
    const narrow = (page.viewportSize()?.width ?? 0) <= 640;
    const tables = page.locator('.lat-said table.verdict');
    for (let i = 0; i < 2; i++) {
      const td = tables.nth(i).locator('tbody td').first();
      expect(await td.evaluate((e) => getComputedStyle(e).display)).toBe(narrow ? 'grid' : 'table-cell');
      if (narrow) {
        expect(await td.evaluate((e) => getComputedStyle(e, '::before').content)).toMatch(/Verdict|Mean of counters|Fable alone|Opus alone/);
        expect(await tables.nth(i).locator('tbody tr').first().evaluate((e) => getComputedStyle(e).display)).toBe('block');
        const wrap = tables.nth(i).locator('xpath=ancestor::div[contains(@class,"lat-tbl")]');
        expect(await wrap.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      }
    }
  });
});

test('nothing visible is set below 12 px, and prose has a line cap', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('.lat-m2 summary').click();
  const small = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const e = n.parentElement!;
      if (!n.textContent!.trim() || e.closest('.sr-only, script, style') || e.offsetParent === null) continue;
      const px = parseFloat(getComputedStyle(e).fontSize);
      if (px < 12) out.push(`${px}px ${e.tagName}.${e.className}: ${n.textContent!.trim().slice(0, 30)}`);
    }
    return out;
  });
  expect(small).toEqual([]);
  const uncapped = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lat-page p, .lat-page li')]
    .filter((e) => e.offsetParent !== null && getComputedStyle(e).maxWidth === 'none' && !e.closest('.pw-band, [data-plain-band]'))
    .map((e) => `${e.tagName}.${e.className}`));
  expect(uncapped).toEqual([]);
});

test('the blue strokes figure: labelled stills, an outlined window, an enlarged detail, and the bars', async ({ page }) => {
  await page.goto(PAGE);
  const fig = page.locator('[data-blue-figure]');
  await fig.scrollIntoViewIfNeeded();
  await expect(fig.getByText('First frame', { exact: true })).toHaveCount(2);
  await expect(fig.getByText('Last frame', { exact: true })).toHaveCount(2);
  const details = fig.locator('img.lat-bdetail');
  await expect(details).toHaveCount(2);
  await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLImageElement>('.lat-bdetail')].map((i) => i.decode())));
  for (const d of await details.all()) expect(await d.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(640);
  // The outline sits inside its still, and the detail is larger than the window it shows.
  const win = (await fig.locator('.lat-bwin').first().boundingBox())!;
  const box = (await fig.locator('.lat-bbox').first().boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(win.x);
  expect(box.x + box.width).toBeLessThanOrEqual(win.x + win.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(win.y + win.height + 1);
  expect((await details.first().boundingBox())!.width).toBeGreaterThanOrEqual(box.width * 1.9);
  await expect(fig.getByText('Kept, clips of 20')).toBeVisible();
  await expect(fig.locator('.sw-v')).toHaveText(['18.5', '8.0']);
  if (isPhone(page)) {
    const pair = fig.locator('.lat-bpair').first();
    const [a, b] = await Promise.all((await pair.locator('.lat-bframe').all()).map((f) => f.boundingBox()));
    expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
    expect(a!.width).toBeGreaterThan(300);
  }
});

test('the viewer keeps its box while it fades out, and its height does not change from one clip to the next', async ({ page }) => {
  test.skip(isPhone(page), 'the viewer is the wide view');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(PAGE);
  await cell(page, 's03-Hd-1').click();
  const dlg = viewer(page);
  await expect(dlg).toBeVisible();
  const height = () => dlg.evaluate((d) => (d as HTMLElement).offsetHeight);
  await expect.poll(() => dlg.evaluate((d) => getComputedStyle(d).opacity)).toBe('1');
  const open = await height();
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    await page.keyboard.press(key);
    await expect(dlg.locator('video')).toHaveCount(1);
    expect(await height()).toBe(open);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(60);
  // Mid-fade: the box is still whole and still holds its clip and frames.
  expect(await height()).toBe(open);
  expect(await dlg.locator('[data-vbody] .lat-detail').count()).toBe(1);
  expect(await dlg.locator('video').evaluate((v) => (v as HTMLVideoElement).paused)).toBe(true);
  await expect(dlg).toBeHidden();
  await expect.poll(() => dlg.locator('[data-vbody] > *').count()).toBe(0);
});

test('the backdrop is instant under reduced motion and fades otherwise', async ({ page }) => {
  test.skip(isPhone(page), 'the viewer is the wide view');
  await page.goto(PAGE);
  await cell(page, 's01-L-1').click();
  const t = () => viewer(page).evaluate((d) => { d.getBoundingClientRect(); return getComputedStyle(d, '::backdrop').transitionDuration; });
  expect(await t()).toBe('0s');
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await cell(page, 's01-L-1').click();
  expect(await t()).toBe('0.2s, 0.2s, 0.2s');
});

test('the picker row is the same height for every wish', async ({ page }) => {
  test.skip(!isPhone(page), 'the picker is the phone view');
  await page.goto(PAGE);
  const row = page.locator('.lat-prow');
  const heights = new Set<number>();
  const mid = new Set<number>();
  for (let i = 0; i < 10; i += 1) {
    heights.add(Math.round((await row.boundingBox())!.height * 10) / 10);
    mid.add(Math.round((await page.locator('.lat-pick-mid').boundingBox())!.height * 10) / 10);
    if (i < 9) await page.locator('[data-step="1"]').click();
  }
  await expect(page.locator('[data-pid]')).toHaveText('s10');
  expect([...heights]).toHaveLength(1);
  expect([...mid]).toHaveLength(1);
});

test('the script running moves nothing at the top of the grid', async ({ page }) => {
  const top = () => page.evaluate(() => {
    const at = (s: string) => Math.round((document.querySelector(s)?.getBoundingClientRect().top ?? NaN) * 10) / 10;
    return window.innerWidth < 960 ? { looks: at('.lat-looks'), prow: at('.lat-prow') } : { h2: at('#grid-h'), bar: at('.lat-bar') };
  });
  await page.route('**/_astro/**/*.js', (r) => r.abort());
  await page.goto(PAGE);
  await expect(page.locator('html')).toHaveAttribute('data-js', '');
  const before = await top();
  await page.unroute('**/_astro/**/*.js');
  await page.reload();
  await expect(page.locator('[data-seed-switch]:visible').first()).toBeVisible();
  await expect.poll(() => page.locator('[data-seed-switch][data-pending]').count()).toBe(0);
  expect(await top()).toEqual(before);
});

test('Play the row keeps the width of its button', async ({ page }) => {
  test.skip(isPhone(page), 'the row is the wide view');
  await page.goto(PAGE);
  const btn = page.locator('tr[data-wish="s04"] [data-play]');
  const w = async () => Math.round((await btn.boundingBox())!.width * 10) / 10;
  const before = await w();
  await btn.click();
  await expect(btn).toHaveText(GRID.stop);
  expect(await w()).toBe(before);
});

test('a row stays on its stills until every clip is ready, and then shows them in the same moment', async ({ page }) => {
  test.skip(isPhone(page), 'the row is the wide view');
  await page.goto(PAGE);
  const row = page.locator('tr[data-wish="s05"]');
  await row.locator('[data-play]').click();
  const videos = row.locator('.lat-l.s1 video');
  await expect(videos).toHaveCount(ARMS.length);
  await expect.poll(() => videos.evaluateAll((vs) => vs.every((v) => v.hasAttribute('data-live')))).toBe(true);
  expect(await videos.evaluateAll((vs) => vs.map((v) => getComputedStyle(v).visibility))).toEqual(ARMS.map(() => 'visible'));
  expect(await videos.first().evaluate((v) => getComputedStyle(v).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

test('the first switch to seed 2 fades onto pictures that are already decoded', async ({ page }) => {
  test.skip(isPhone(page), 'the grid is the wide view');
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
      if (document.documentElement.dataset.seed !== '2') return;
      const vh = innerHeight;
      const shown = [...document.querySelectorAll<HTMLImageElement>('.lat-l.s2 img')].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < vh; });
      (window as unknown as { __flip: unknown }).__flip = { n: shown.length, loaded: shown.filter((i) => i.complete && i.naturalWidth > 1).length };
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-seed'] }));
  });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Seed: 2' }).first().hover();
  await expect.poll(() => page.locator('.lat-l.s2 img[data-src]').count()).toBe(0);
  await page.getByRole('button', { name: 'Seed: 2' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-seed', '2');
  const flip = await page.evaluate(() => (window as unknown as { __flip: { n: number; loaded: number } }).__flip);
  expect(flip.n).toBeGreaterThan(0);
  expect(flip.loaded).toBe(flip.n);
});

for (const seed of [1, 2]) {
  test(`every picture on the page has loaded after scrolling it, seed ${seed}`, async ({ page }) => {
    await page.goto(`${PAGE}${seed === 2 ? '?seed=2' : ''}`);
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
      window.scrollTo(0, 0);
    });
    await expect.poll(() => page.evaluate(() => [...document.images].filter((i) => i.offsetParent && !(i.complete && i.naturalWidth > 0)).map((i) => i.currentSrc || i.src)), { timeout: 10_000 }).toEqual([]);
    expect(await page.evaluate(() => document.images.length)).toBeGreaterThan(20);
  });
}
