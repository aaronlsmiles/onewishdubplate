import type { Page } from '@playwright/test';
import { expect, test, world } from './helpers';
import { CHAPTERS, NOTES, UI } from '../src/content/plainwords';

const band = (page: Page) => page.locator('[data-plain-band]');
const invite = (page: Page) => page.locator('[data-plain-invite]');
const follow = (page: Page) => page.locator('[data-plain-follow]');
const tabSvg = (page: Page) => page.locator('svg.tab-svg:visible');
const activeIs = (page: Page, sel: string) => page.evaluate((s) => document.activeElement?.matches(s) === true, sel);
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The page's body with the layer's own two pieces (the invite and the switch) taken out, and nothing else changed. */
const bodyWithoutLayer = (page: Page) => page.evaluate(() => {
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-plain-invite], [data-plain-switch]').forEach((e) => e.remove());
  clone.querySelectorAll('script').forEach((e) => e.remove());
  return clone.innerHTML.replace(/\s+/g, ' ');
});

test('the trail: open from the invite, read the three chapters, see the notes, hide', async ({ page }) => {
  await page.goto('/');
  await expect(invite(page)).toBeVisible();
  await expect(follow(page)).toHaveText(`${UI.follow} →`);
  await expect(band(page)).toHaveCount(0);
  await follow(page).click();

  // Open: the band is shown, focus has moved into it, and the invite has stepped aside.
  await expect(band(page)).toBeVisible();
  expect(await activeIs(page, '[data-plain-band]')).toBe(true);
  await expect(invite(page)).toBeHidden();
  await expect(page.locator('[data-plain-switch]')).toHaveAttribute('aria-pressed', 'true');

  for (const [i, c] of CHAPTERS.entries()) {
    await expect(band(page)).toHaveAccessibleName(`${UI.label} · ${i + 1} of ${CHAPTERS.length}`);
    await expect(band(page).locator('.pw-title')).toHaveText(c.title);
    for (const p of c.band) await expect(band(page).getByText(p, { exact: true })).toBeVisible();
    // Only this chapter is on the page, and the map rings it.
    await expect(band(page).locator('.pw-text p')).toHaveCount(c.band.length);
    await expect(band(page).locator('[aria-current="step"]')).toContainText(c.title);
    const next = CHAPTERS[i + 1];
    if (next) {
      await expect(band(page).locator('[data-plain-next]')).toHaveText(`Next: ${next.title} →`);
      await band(page).locator('[data-plain-next]').click();
      expect(await activeIs(page, '[data-plain-band]')).toBe(true);
    } else {
      await expect(band(page).locator('[data-plain-next]')).toBeHidden();
    }
  }

  // The three notes, each before the thing it explains.
  const before = (note: string, thing: string) => page.evaluate(([n, t]) => {
    const a = document.querySelector(n!), b = document.querySelector(t!);
    return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  }, [`[data-note="${note}"]`, thing]);
  // The wishbox's note belongs to the room; the replay has no wishbox.
  for (const id of Object.keys(NOTES).filter((n) => n !== 'wish')) await expect(page.locator(`[data-note="${id}"]`)).toBeVisible();
  await expect(page.locator('[data-note="wish"]')).toHaveCount(0);
  await expect(page.locator('[data-note="bill"]')).toContainText('This box is the bill');
  expect(await before('bill', '[data-bill] [data-for]:not([hidden]) .figures')).toBe(true);
  // From 1100 px the bill's and the scrubber's notes sit in a row above the cards (so the cards end together); below, inside them.
  const wide = await page.evaluate(() => matchMedia('(min-width: 1100px)').matches);
  expect(await page.locator(wide ? '.wish > .pw-note' : '[data-bill] > .pw-note, [data-player] > .pw-note').count()).toBe(2);
  expect(await before('scrub', '[data-player] .transport')).toBe(true);
  expect(await before('fork', 'svg.tab-svg')).toBe(true);
  // The fork note is ringed on the tab at the first fork's wish, n006, in every layout.
  await expect(tabSvg(page).locator('.pw-fork-ring')).toHaveCount(1);
  const fork = world.nodes.find((n) => n.id === 'n006')!;
  expect(fork).toBeTruthy();
  const ringBox = (await tabSvg(page).locator('.pw-fork-ring').boundingBox())!;
  const nodeBox = (await tabSvg(page).locator('[data-node="n006"] rect.frame').boundingBox())!;
  expect(Math.abs(ringBox.x + ringBox.width / 2 - (nodeBox.x + nodeBox.width / 2))).toBeLessThan(4);
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);

  // Hide: the layer is gone, focus is back on the invite.
  await band(page).locator('[data-plain-hide]').click();
  await expect(band(page)).toHaveCount(0);
  await expect(page.locator('.pw-note, .pw-fork-ring')).toHaveCount(0);
  await expect(invite(page)).toBeVisible();
  expect(await activeIs(page, '[data-plain-follow]')).toBe(true);
  await expect(page.locator('[data-plain-switch]')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => document.documentElement.dataset.plain)).toBe('off');
});

test('the story map turns the chapter, and the top-bar switch brings the layer back', async ({ page }, info) => {
  await page.goto('/?plain=1');
  await expect(band(page)).toBeVisible();
  const map = band(page).locator('.pw-map');
  if (info.project.name === 'desktop') {
    await expect(map).toBeVisible();
    await map.getByRole('button', { name: /What a fork is/ }).click();
    await expect(band(page).locator('.pw-title')).toHaveText('What a fork is');
  } else {
    await expect(map).toBeHidden(); // phones keep to the position line and Next
  }
  await page.locator('[data-plain-switch]').click(); // off
  await expect(band(page)).toHaveCount(0);
  await page.locator('[data-plain-switch]').click(); // on again, from the first chapter
  await expect(band(page)).toBeVisible();
  await expect(band(page).locator('.pw-title')).toHaveText(CHAPTERS[0]!.title);
  expect(await activeIs(page, '[data-plain-band]')).toBe(true);
});

test('?plain=1 opens straight into the layer, survives wishes and Play the chain, and a reader\'s own toggle drops it', async ({ page }) => {
  await page.goto('/?plain=1');
  await expect(band(page)).toBeVisible();
  await expect(invite(page)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.dataset.plain)).toBe('on');
  await tabSvg(page).locator('[data-node="n004"]').click();
  expect(new URL(page.url()).search).toBe('?plain=1&w=n004');
  await expect(page.locator('[data-note]')).toHaveCount(3);
  await page.locator('[data-chain]').click();
  expect(new URL(page.url()).searchParams.get('plain')).toBe('1');
  await page.locator('[data-chain]').click(); // stop
  // The reader's own click settles it, and the address keeps the wish.
  await page.locator('[data-plain-switch]').click();
  expect(new URL(page.url()).search).toBe(`?w=${new URL(page.url()).searchParams.get('w')}`);
  await expect(band(page)).toHaveCount(0);
  await page.reload();
  await expect(band(page)).toHaveCount(0); // the choice they made is what a reload keeps
  await page.goto('/?plain=0');
  await expect(band(page)).toHaveCount(0);
  await page.goto('/');
  await follow(page).click();
  await page.reload();
  await expect(band(page)).toBeVisible(); // remembered
});

test('data-plain is set in the head, before any script runs', async ({ page }) => {
  await page.route('**/_astro/**', (r) => (r.request().url().endsWith('.js') ? r.abort() : r.continue()));
  await page.goto('/?plain=1');
  expect(await page.evaluate(() => document.documentElement.dataset.plain)).toBe('on');
  await expect(invite(page)).toBeHidden(); // without script the invite is not offered either
});

test('with the layer off the page is the page as it was: no layer markup, and a round trip leaves nothing behind', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  for (const c of CHAPTERS) for (const p of c.band) expect(html).not.toContain(p.slice(0, 30));
  for (const n of Object.values(NOTES).flat()) expect(html).not.toContain(n.slice(0, 30));
  expect(html).not.toContain('data-plain-band');
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.dataset.plain)).toBe('off');
  await expect(page.locator('.pw-band, .pw-note, .pw-fork-ring')).toHaveCount(0);
  const before = await bodyWithoutLayer(page);
  await follow(page).click();
  await band(page).locator('[data-plain-hide]').click();
  expect(await bodyWithoutLayer(page)).toBe(before);
});

test('keyboard: the invite, the way on, the story map and the way out are all reachable and focus follows', async ({ page }, info) => {
  await page.goto('/');
  await follow(page).focus();
  await page.keyboard.press('Enter');
  expect(await activeIs(page, '[data-plain-band]')).toBe(true);
  const reached = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Tab');
    reached.add(await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      return e.closest('[data-plain-band]') ? (e.dataset.plainNext !== undefined ? 'next' : e.dataset.plainHide !== undefined ? 'hide' : e.classList.contains('pw-stop') ? 'stop' : 'band-other') : 'outside';
    }));
  }
  expect(reached.has('next')).toBe(true);
  expect(reached.has('hide')).toBe(true);
  if (info.project.name === 'desktop') expect(reached.has('stop')).toBe(true);
  await page.locator('[data-plain-hide]').focus();
  await page.keyboard.press('Enter');
  expect(await activeIs(page, '[data-plain-follow]')).toBe(true);
});

test('no sideways scroll with the layer on, down to a 320 px window, in every chapter', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/?plain=1');
    for (let i = 0; i < CHAPTERS.length; i += 1) {
      expect(await noSideScroll(page), `${width}px, chapter ${i + 1}`).toBeLessThanOrEqual(0);
      const spill = await page.evaluate(() => [...document.querySelectorAll('.pw-band, .pw-note')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length);
      expect(spill).toBe(0);
      if (i < CHAPTERS.length - 1) await band(page).locator('[data-plain-next]').click();
    }
  }
  // 200% text: the layer's text doubles and still fits.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?plain=1');
  await page.addStyleTag({ content: '.pw-text, .pw-title, .pw-pos, .pw-next, .pw-quiet, .pw-btn { font-size: 200% !important; }' });
  expect(await page.evaluate(() => [...document.querySelectorAll('.pw-band, .pw-note')].filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5).length)).toBe(0);
});

test('a standing price gets two lines at every width, not one', async ({ page }) => {
  await page.goto('/');
  const lines = await page.locator('[data-bill] [data-for]:visible .standing .p').evaluateAll((els) => els.map((e) => {
    const h = e.getBoundingClientRect().height, lh = parseFloat(getComputedStyle(e).lineHeight);
    return { lines: Math.round(h / lh), cut: e.scrollHeight > e.clientHeight + 1, text: (e as HTMLElement).title };
  }));
  expect(Math.max(...lines.map((l) => l.lines))).toBe(2);
  for (const l of lines) expect(l.lines).toBeLessThanOrEqual(2);
});

test('with the layer on, the player and the bill still end together at 1100 px and up', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  await page.goto('/?plain=1');
  const bottom = async (sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return b.y + b.height; };
  expect(Math.abs((await bottom('.player')) - (await bottom('.bill')))).toBeLessThanOrEqual(2);
  expect(Math.abs((await bottom('.reading')) - (await bottom('.provenance')))).toBeLessThanOrEqual(2);
});

test('the top bar: one row from 360 px, two below, never sideways, the controls read as controls', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'sets its own viewports');
  for (const width of [390, 360, 320]) {
    for (const url of ['/', '/?plain=1']) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      const mids = await page.locator('.bar-in > *:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }));
      const rows = Math.max(...mids) - Math.min(...mids) < 6 ? 1 : 2;
      expect(rows, `${width} ${url}`).toBe(width >= 360 ? 1 : 2);
      await expect(page.locator('.bar nav')).toBeHidden(); // "Replay" is the only page: the wordmark is the way home
      await expect(page.locator('[data-theme-toggle]')).toHaveAccessibleName(/^Theme: (system|light|dark)$/);
      expect(await page.locator('[data-theme-toggle]').evaluate((b) => getComputedStyle(b).borderTopWidth)).toBe('1px');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} ${url}`).toBeLessThanOrEqual(0);
      // The switch sits at the bar's right, beside the toggle, never floating mid-bar (480-640 too).
      const [sw, th] = await Promise.all([page.locator('[data-plain-switch]').boundingBox(), page.locator('[data-theme-toggle]').boundingBox()]);
      if (rows === 1) expect(th!.x - (sw!.x + sw!.width)).toBeLessThanOrEqual(12);
    }
  }
  for (const width of [600, 500]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const [sw, th] = await Promise.all([page.locator('[data-plain-switch]').boundingBox(), page.locator('[data-theme-toggle]').boundingBox()]);
    expect(th!.x - (sw!.x + sw!.width), `${width}`).toBeLessThanOrEqual(12);
  }
});

test('on a phone, Next brings the new chapter\'s top onto the screen', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await page.goto('/?plain=1');
  for (let i = 0; i < CHAPTERS.length - 1; i += 1) {
    await band(page).locator('[data-plain-next]').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 300)); // the chapter's head is well above the screen
    expect((await band(page).boundingBox())!.y).toBeLessThan(0);
    await band(page).locator('[data-plain-next]').click();
    await expect.poll(async () => (await band(page).boundingBox())!.y).toBeGreaterThanOrEqual(-1);
    expect((await band(page).boundingBox())!.y).toBeLessThan(200);
    await expect(band(page).locator('.pw-title')).toHaveText(CHAPTERS[i + 1]!.title);
  }
});

test('the blue fork ring and the gold selection loop never cross, whichever tab width', async ({ page }, info) => {
  const widths = info.project.name === 'phone' ? [390, 360] : [1440, 1100, 1024, 900, 700];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/?plain=1');
    for (const id of ['n006', 'n005', 'n006']) {
      await tabSvg(page).locator(`[data-node="${id}"]`).click();
      const crossings = await page.evaluate(() => {
        const svg = [...document.querySelectorAll('svg.tab-svg')].find((s) => getComputedStyle(s).display !== 'none') as SVGSVGElement;
        const ring = svg.querySelector('path.pw-fork-ring') as SVGPathElement;
        const loop = svg.querySelector('[data-node="n006"] path.loop') as SVGPathElement;
        if (getComputedStyle(loop).display === 'none') return { skipped: true, hits: 0 };
        const m = ring.transform.baseVal.consolidate()!.matrix;
        let hits = 0;
        const n = ring.getTotalLength();
        for (let i = 0; i <= 240; i += 1) {
          const p = ring.getPointAtLength((n * i) / 240);
          const pt = new DOMPoint(p.x * m.a + m.e, p.y * m.d + m.f);
          if (loop.isPointInStroke(pt)) hits += 1;
        }
        return { skipped: false, hits };
      });
      expect(crossings.hits, `${id} selected at ${width}`).toBe(0);
    }
  }
});

test('the band\'s place is held from first paint when the layer is on, and nothing shifts when it is filled', async ({ page }) => {
  await page.route('**/_astro/**', (r) => (r.request().url().endsWith('.js') ? r.abort() : r.continue()));
  await page.goto('/?plain=1');
  await expect(page.locator('.pw-shell')).toHaveCount(1);
  const held = (await page.locator('.tab').boundingBox())!.y;
  await page.unroute('**/_astro/**');
  await page.goto('/?plain=1');
  await expect(band(page)).toBeVisible();
  await expect(page.locator('.pw-shell')).toHaveCount(0);
  const filled = (await page.locator('.tab').boundingBox())!.y;
  expect(Math.abs(filled - held), 'the tab moves by less than 60 px when the band replaces its shell').toBeLessThan(60);
  // off: no shell at all
  await page.goto('/?plain=0');
  await expect(page.locator('.pw-shell')).toHaveCount(0);
});

test('at 1100 px and up the notes row: each note is as wide as its words and sits at its row\'s foot, above its card', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  await page.goto('/?plain=1');
  const [s, b, player, bill] = await Promise.all(['[data-note="scrub"]', '[data-note="bill"]', '.player', '.bill'].map((q) => page.locator(q).first().boundingBox()));
  // the foot of each note meets the top of its card (one gap)
  expect(Math.abs(s!.y + s!.height + 16 - player!.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(b!.y + b!.height + 16 - bill!.y)).toBeLessThanOrEqual(2);
  expect(s!.width).toBeLessThan(player!.width); // not stretched across the card
});
