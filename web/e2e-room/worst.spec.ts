// The room's worst cases (Phase 7.2, break-ui): the difficult wishes and rooms of tools/e2e-seed.ts's `worst`, `twoforks` and `closed` scenarios, and the
// difficult wishes a visitor can type on the `flow` room. Each is held to the same bar: no sideways scroll, a clean console, no text cut by its own box,
// and (on a phone) no control under 44 px.
import type { Page } from '@playwright/test';
import { expect, selectedId, tab, test, tiles, url, violations, watch } from './helpers';
import { ARABIC_WISH, CHINESE_WISH, LONG_WORD_WISH, SIXTY_WORDS } from '../tools/e2e-seed.ts';

/** Text running past its own box (overflow left visible), anything past the viewport, and the phone's small controls. */
async function problemsOn(page: Page): Promise<{ side: boolean; cut: string[]; out: string[]; small: string[] }> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const html = [...document.querySelectorAll('main *')].filter((e) => vis(e) && !(e instanceof SVGElement));
    const cut = html.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible' && e.clientWidth > 0).map((e) => `${e.tagName}.${(e as HTMLElement).className}`);
    const out = html.filter((e) => { const r = e.getBoundingClientRect(); return r.right > vw + 1 || r.left < -1; }).map((e) => `${e.tagName}.${(e as HTMLElement).className}`);
    const small = vw > 600 ? [] : [...document.querySelectorAll('button, a[href], input, textarea, select')]
      .filter((e) => vis(e) && !(e as HTMLElement).classList.contains('skip-link') && getComputedStyle(e).display !== 'inline')
      .filter((e) => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; })
      .map((e) => `${(e.textContent || (e as HTMLInputElement).id).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
    return { side: document.documentElement.scrollWidth > vw, cut, out, small };
  });
}
async function clean(page: Page, w: ReturnType<typeof watch>): Promise<void> {
  expect(await problemsOn(page)).toEqual({ side: false, cut: [], out: [], small: [] });
  expect(await violations(page)).toEqual([]);
  expect(w.problems).toEqual([]);
}

test.describe('the worst room: every difficult wish, then ten forks', () => {
  const wishes: [string, string, RegExp][] = [
    ['v001', 'sixty words', /^Let the whole house learn/],
    ['v002', 'one word', /^Rain\.$/],
    ['v003', 'both drafts failed', /^Let the stairs go up for ever\.$/],
    ['v004', 'all Arabic', /^لتفتح/],
    ['v005', 'all Chinese, promoted', /^愿每一扇门/],
    ['v006', 'one very long word', /^Donaudampf/],
    ['v007', 'near the 400-character cap, one draft failed', /^Let the whole house breathe/],
    ['v016', 'the ninth fork', /^Fork 9:/],
    ['v017', 'the tenth fork, still rendering', /^$/],
  ];
  for (const [id, what, heading] of wishes) {
    test(`${id}: ${what}`, async ({ page }) => {
      const w = watch(page);
      await page.goto(url('worst', `/room?w=${id}`));
      expect(new URL(page.url()).searchParams.get('w')).toBe(id);
      const h2 = page.locator('.wish-head [data-for]:visible h2');
      if (id !== 'v017') await expect(h2).toHaveText(heading);
      await clean(page, w);
    });
  }

  test('no clips: both drafts say so in plain words, and there is nothing to play', async ({ page }) => {
    await page.goto(url('worst', '/room?w=v003'));
    await expect(page.locator('[data-lane-note]:visible').filter({ hasText: 'did not render' })).toHaveCount(2);
    await expect(page.locator('video[data-clip][src]')).toHaveCount(0);
    await expect(page.locator('[data-play]')).toBeHidden();
  });

  test('ten visitor forks: ten lanes, every tile inside the drawing, the console clean', async ({ page }) => {
    const w = watch(page);
    await page.goto(url('worst'));
    await expect(tiles(page)).toHaveCount(17);
    await expect(page.locator('svg.tab-svg:visible g.totals[data-lane^="vb"]')).toHaveCount(10);
    // Each visible tile's box is inside the svg's own box (the row tab scrolls inside its card, so only the svg is measured).
    const box = await page.evaluate(() => {
      const visible = [...document.querySelectorAll('svg.tab-svg')].find((s) => s.getBoundingClientRect().width > 0) as SVGSVGElement;
      const r = visible.getBoundingClientRect();
      return [...visible.querySelectorAll('rect.tile, image')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < r.left - 1 || b.right > r.right + 1; }).length;
    });
    expect(box).toBe(0);
    await clean(page, w);
  });

  test('the keys walk down the ten nested forks, wish by wish, to the last', async ({ page }) => {
    await page.goto(url('worst', '/room?w=v007'));
    const dir = (await tab(page).getAttribute('data-orientation')) === 'row' ? 'ArrowDown' : 'ArrowRight';
    await tab(page).locator('[aria-pressed="true"]').focus();
    // v007 heads the lane; each fork (v008 to v017) drops from the wish before it.
    for (let seq = 8; seq <= 17; seq++) {
      const id = `v${String(seq).padStart(3, '0')}`;
      await page.keyboard.press(dir);
      await page.keyboard.press('Enter');
      expect(await selectedId(page), id).toBe(id);
    }
  });
});

test.describe('twelve visitors with two visitor forks', () => {
  test('twelve tiles, two fork lanes, one still drafting, nothing broken', async ({ page }) => {
    const w = watch(page);
    await page.goto(url('twoforks'));
    await expect(tiles(page)).toHaveCount(12);
    await expect(page.locator('svg.tab-svg:visible g.totals[data-lane^="vb"]')).toHaveCount(2);
    await expect(tiles(page).last()).toContainText('drafting');
    await clean(page, w);
    await page.goto(url('twoforks', '/room?w=v008'));
    await expect(page.locator('.wish-head [data-for]:visible h2')).toContainText('Let the whole house breathe');
    await clean(page, w);
  });
});

test('zero visitors: the room says so, and the page holds', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('closed'));
  await expect(tiles(page)).toHaveCount(0);
  await clean(page, w);
});

test.describe('the wishbox with difficult words', () => {
  const ask = async (page: Page, wish: string) => {
    await page.locator('#wb-text').fill(wish);
    await page.locator('[data-submit]').click();
  };
  const reset = () => fetch('http://127.0.0.1:4390/_reset', { method: 'POST' });

  test('a sixty-word wish reads back whole and the box holds', async ({ page }) => {
    await reset();
    const w = watch(page);
    await page.goto(url('flow'));
    await ask(page, SIXTY_WORDS);
    await expect(page.locator('[data-wishbox]')).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
    await expect(page.locator('[data-reading-text]')).toContainText('neighbours, hearing it, put down their tools.');
    await clean(page, w);
    await page.locator('[data-leave-button]').click();
  });

  test('a one-word wish is read', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    await ask(page, 'Rain.');
    await expect(page.locator('[data-wishbox]')).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
    await expect(page.locator('[data-reading-text]')).toHaveText('The witness reads: Rain.');
    expect((await problemsOn(page)).small).toEqual([]);
    await page.locator('[data-leave-button]').click();
  });

  test('an all-Arabic and an all-Chinese wish are read, and a long word breaks inside the box', async ({ page }) => {
    await reset();
    const w = watch(page);
    await page.goto(url('flow'));
    for (const text of [ARABIC_WISH, CHINESE_WISH]) {
      await ask(page, text);
      await expect(page.locator('[data-wishbox]')).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
      await expect(page.locator('[data-reading-text]')).toContainText(text);
      await clean(page, w);
      if (text === CHINESE_WISH) break;
      await page.locator('[data-leave-button]').click();
      await expect(page.locator('[data-wishbox]')).toHaveAttribute('data-state', 'idle');
    }
    await page.locator('[data-leave-button]').click();
  });

  test('a long unbroken word in a wish does not widen the box', async ({ page }) => {
    await reset();
    const w = watch(page);
    await page.goto(url('flow'));
    await ask(page, LONG_WORD_WISH);
    await expect(page.locator('[data-wishbox]')).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
    await clean(page, w);
    await page.locator('[data-leave-button]').click();
  });

  test('a word that mixes Latin and Cyrillic is refused in a plain line before anything is reserved, and the line fits', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    await ask(page, 'Let the pаss stay open.'); // the a is Cyrillic
    await expect(page.locator('[data-status]')).toHaveText('A word in this wish mixes Latin letters with Cyrillic or Greek ones. Write each word in one alphabet.');
    await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
    expect(await problemsOn(page)).toEqual({ side: false, cut: [], out: [], small: [] });
  });
});
