import type { Page } from '@playwright/test';
import { fixedScale } from '../src/lib/timeline';
import { expect, test, world } from './helpers';

const tab = (page: Page) => page.locator('svg.tab-svg:visible');
const selectedId = (page: Page) => page.locator('svg.tab-svg:visible [aria-pressed="true"]').getAttribute('data-node');

function watch(page: Page): string[] {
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

test('the Tab key reaches the tab, on the selected wish, and leaves it again', async ({ page }) => {
  await page.goto('/');
  let reached = false;
  for (let i = 0; i < 12 && !reached; i += 1) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => !!document.activeElement?.closest('svg.tab-svg') && document.activeElement?.hasAttribute('data-node') === true);
  }
  expect(reached).toBe(true);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.node)).toBe('n010');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('svg.tab-svg'))).toBe(false);
});

/** Sample the selected wish's loop and report any point inside a text box of the visible tab. */
function loopCrossings(page: Page, id: string) {
  return page.evaluate((id) => {
    const visible = [...document.querySelectorAll('svg.tab-svg')].find((s) => getComputedStyle(s).display !== 'none') as SVGSVGElement;
    const loop = visible.querySelector(`[data-node="${id}"] path.loop`) as SVGPathElement;
    const boxes = [...visible.querySelectorAll('text')].map((t) => t.getBBox());
    const hits: string[] = [];
    const total = loop.getTotalLength();
    for (let i = 0; i <= 200; i += 1) {
      const p = loop.getPointAtLength((total * i) / 200);
      for (const b of boxes) if (p.x >= b.x - 1 && p.x <= b.x + b.width + 1 && p.y >= b.y - 1 && p.y <= b.y + b.height + 1) hits.push(`${p.x.toFixed(0)},${p.y.toFixed(0)}`);
    }
    return hits;
  }, id);
}

test('the selection loop never crosses text, whichever wish is selected and at every tab width', async ({ page }, info) => {
  const widths = info.project.name === 'phone' ? [390] : [1440, 1024, 900, 700];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    for (const n of world.nodes) {
      await tab(page).locator(`[data-node="${n.id}"]`).click();
      expect(await loopCrossings(page, n.id), `${n.id} at ${width}`).toEqual([]);
    }
  }
});

test('?plain=1 survives selection changes', async ({ page }) => {
  await page.goto('/?plain=1');
  await tab(page).locator('[data-node="n004"]').click();
  expect(new URL(page.url()).search).toBe('?plain=1&w=n004');
  await page.reload();
  expect(await selectedId(page)).toBe('n004');
});

test('a link to a wish paints that wish before any script runs', async ({ page }) => {
  await page.route('**/_astro/**', (r) => (r.request().url().endsWith('.js') ? r.abort() : r.continue()));
  await page.goto('/?w=n003');
  expect(await selectedId(page)).toBe('n003');
  await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText("Light the trains' lamps, for one night.");
  await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('src', /n003-wished/);
});

test('the page never scrolls sideways, whichever wish is open', async ({ page }) => {
  await page.goto('/');
  for (const id of ['n010', 'n002', 'n006', 'n009']) {
    await tab(page).locator(`[data-node="${id}"]`).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});

test('the footer ends the page: the start frame\'s CC BY 4.0 credit (linked), the Runway and Claude credit, the code and the film', async ({ page }) => {
  await page.goto('/');
  const foot = page.locator('footer.foot');
  await foot.scrollIntoViewIfNeeded();
  await expect(foot).toBeVisible();
  await expect(foot).toContainText('Start frame: StillDrawn est-line-2 (Aaron Smiles), CC BY 4.0, cropped and animated.');
  await expect(foot.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  await expect(foot).toContainText('Clips made with Runway Gen-4.5; readings by Claude.');
  await expect(foot.getByRole('link', { name: 'Code: MIT' })).toHaveAttribute('href', 'https://github.com/aaronlsmiles/onewishdubplate');
  await expect(foot.getByRole('link', { name: 'Watch the film' })).toHaveAttribute('href', 'https://media.studionephele.com/onewishdubplate/films/v1/film-16x9.mp4');
  // Below everything the page shows, inside the column, and no sideways scroll for it.
  const box = await page.evaluate(() => {
    const f = document.querySelector('footer.foot')!.getBoundingClientRect();
    const m = document.querySelector('main')!.getBoundingClientRect();
    return { footTop: f.top + scrollY, mainBottom: m.bottom + scrollY, footRight: f.right, inner: innerWidth, side: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(box.footTop).toBeGreaterThanOrEqual(box.mainBottom);
  expect(box.footRight).toBeLessThanOrEqual(box.inner);
  expect(box.side).toBeLessThanOrEqual(0);
});

test('Play the chain plays the trunk in order, and pressing it again stops it', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = watch(page);
  await page.goto('/');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
  const button = page.locator('[data-chain]');
  await expect(button).toHaveText('Play the chain');
  await button.click();
  await expect(button).toHaveText('Stop the chain · 1 of 7');
  expect(await selectedId(page)).toBe('n001');
  await expect.poll(() => selectedId(page), { timeout: 30_000 }).toBe('n002');
  await button.click();
  await expect(button).toHaveText('Play the chain');
  expect(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused))).toBe(true);
  // And Escape stops it too.
  await button.click();
  await expect(button).toHaveText(/^Stop the chain · \d of \d$/);
  await page.keyboard.press('Escape');
  await expect(button).toHaveText('Play the chain');
  expect(errors).toEqual([]);
});

test.describe('layout by width', () => {
  test('1440: the wish starts on the first screen, and the tab is about 490 px tall', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'desktop only');
    await page.goto('/');
    const tabBox = (await page.locator('.tab').boundingBox())!;
    // Five lanes since Room (b4, the first promoted wish), drawn a little scaled: it was about 440 with four.
    expect(tabBox.height).toBeLessThanOrEqual(500);
    const h2 = (await page.locator('.wish-head [data-for]:visible h2').boundingBox())!;
    const clips = (await page.locator('.clips video').first().boundingBox())!;
    expect(h2.y + h2.height).toBeLessThan(900);
    expect(clips.y).toBeLessThan(900 - 100);
    // Two rows of two end together.
    const bottom = async (sel: string) => (await page.locator(sel).boundingBox())!.y + (await page.locator(sel).boundingBox())!.height;
    expect(Math.abs((await bottom('.reading')) - (await bottom('.provenance')))).toBeLessThanOrEqual(2);
  });

  test('1024: the tab and the wish sit side by side; 768: they stack; no dead strip, no sideways scroll', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own viewports');
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    const t = (await page.locator('.tab').boundingBox())!;
    const p = (await page.locator('.player').boundingBox())!;
    expect(p.x).toBeGreaterThanOrEqual(t.x + t.width);
    expect(Math.abs(p.x + p.width - (1024 - 24))).toBeLessThanOrEqual(2); // the wish reaches the right-hand margin
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 768, height: 900 });
    const t2 = (await page.locator('.tab').boundingBox())!;
    const p2 = (await page.locator('.player').boundingBox())!;
    expect(p2.y).toBeGreaterThanOrEqual(t2.y + t2.height);
    expect(p2.width).toBeGreaterThan(660);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // The visible SVG is drawn at its own width, not scaled down.
    const scale = await page.evaluate(() => {
      const s = [...document.querySelectorAll('svg.tab-svg')].find((x) => getComputedStyle(x).display !== 'none') as SVGSVGElement;
      return s.getBoundingClientRect().width / Number(s.getAttribute('width'));
    });
    expect(scale).toBeGreaterThanOrEqual(0.99);
  });

  test('1440: the tab fits its box, scaled no further than the row allows; 390: it is drawn at its own size', async ({ page }, info) => {
    await page.goto('/');
    const { scale, width } = await page.evaluate(() => {
      const s = [...document.querySelectorAll('svg.tab-svg')].find((x) => getComputedStyle(x).display !== 'none') as SVGSVGElement;
      return { scale: s.getBoundingClientRect().width / Number(s.getAttribute('width')), width: Number(s.getAttribute('width')) };
    });
    // Room's n011 sits a column past the trunk's end, so the row is drawn wider than the 1440 box and fits it scaled.
    if (info.project.name === 'desktop') expect(scale).toBeCloseTo(fixedScale(width), 2);
    else expect(scale).toBeGreaterThanOrEqual(0.99);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test('the standing prices in the bill are controls that select their wish', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-bill] [data-for]:visible [data-select="n004"]').click();
  expect(await selectedId(page)).toBe('n004');
  // Two lines each at most, at every width: the row is no taller than two lines of price text.
  const heights = await page.locator('[data-bill] [data-for]:visible .standing li').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  for (const h of heights) expect(h).toBeLessThanOrEqual(56);
});

test('on a phone, a keyboard-started selection jumps and a pointer one smooths', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the column tab is the phone layout');
  await page.addInitScript(() => {
    (window as unknown as { __scrolls: unknown[] }).__scrolls = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (arg?: boolean | ScrollIntoViewOptions) {
      (window as unknown as { __scrolls: unknown[] }).__scrolls.push(typeof arg === 'object' ? (arg.behavior ?? null) : null);
      return orig.call(this, arg as ScrollIntoViewOptions);
    };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const scrolls = () => page.evaluate(() => (window as unknown as { __scrolls: unknown[] }).__scrolls);
  await tab(page).locator('[data-node="n002"]').focus();
  await page.keyboard.press('Enter');
  await expect.poll(scrolls).toEqual(['auto']);
  await tab(page).locator('[data-node="n003"]').click();
  await expect.poll(scrolls).toEqual(['auto', 'smooth']);
});

test('on a phone, choosing a wish scrolls to it and the way back is offered', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the column tab is the phone layout');
  await page.goto('/');
  await tab(page).locator('[data-node="n002"]').click();
  await expect(page.locator('[data-player]')).toBeInViewport();
  await page.locator('.back').click();
  await expect(page.locator('#tab-h')).toBeInViewport();
});

for (const plain of [false, true]) {
  for (const [width, height] of [[1024, 900], [1099, 900], [1024, 700]] as const) {
    test(`the sticky tab pane never hides a wish (${width}x${height}, layer ${plain ? 'on' : 'off'})`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'sets its own viewports');
      await page.setViewportSize({ width, height });
      await page.goto(plain ? '/?plain=1' : '/');
      const inside = async (sel: string) => {
        const el = page.locator(sel).first();
        await el.scrollIntoViewIfNeeded();
        const [b, pane] = await Promise.all([el.boundingBox(), page.locator('.tab').boundingBox()]);
        expect(b && pane).toBeTruthy();
        expect(b!.y).toBeGreaterThanOrEqual(pane!.y - 1);
        expect(b!.y + b!.height).toBeLessThanOrEqual(pane!.y + pane!.height + 1);
        expect(b!.y).toBeGreaterThanOrEqual(0);
        expect(b!.y + b!.height).toBeLessThanOrEqual(height);
      };
      // The pane is never taller than the window.
      expect((await page.locator('.tab').boundingBox())!.height).toBeLessThanOrEqual(height);
      // Scroll the page down: the pane stays, and n010 and the trunk's totals are reachable and visible in it.
      await page.mouse.wheel(0, 3000);
      await inside('svg.tab-svg:visible [data-node="n010"]');
      await inside('svg.tab-svg:visible g.totals[data-lane="trunk"]');
      // Choosing the last fork keeps that wish in view too.
      await page.locator('svg.tab-svg:visible [data-node="n009"]').click();
      await inside('svg.tab-svg:visible [data-node="n009"]');
    });
  }
}

test('provenance stacked: the label column starts at the left, the numbers keep to the right', async ({ page }) => {
  await page.goto('/');
  const cells = await page.locator('[data-provenance] [data-for]:visible td.num').evaluateAll((els) => els.map((e) => ({ label: getComputedStyle(e, '::before').textAlign, value: getComputedStyle(e).textAlign })));
  expect(cells.length).toBeGreaterThan(0);
  for (const c of cells) { expect(['left', 'start']).toContain(c.label); expect(['right', 'end']).toContain(c.value); }
});
