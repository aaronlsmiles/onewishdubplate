// The room page as the server draws it, with 0, 1, 3 and 12 visitor wishes seeded (each its own local room), at 1440 and 390, light and dark.
import { inlineContent } from '../src/lib/room/csp-html';
import { expect, noSideScroll, selectedId, tab, test, tiles, url, violations, watch } from './helpers';
import type { Page } from '@playwright/test';

const COUNTS = [['closed', 0], ['one', 1], ['three', 3], ['twelve', 12]] as const;
const keyFor = async (page: Page) => ((await tab(page).getAttribute('data-orientation')) === 'row' ? { down: 'ArrowDown', next: 'ArrowRight' } : { down: 'ArrowRight', next: 'ArrowDown' });

for (const [room, n] of COUNTS) {
  test(`${n} visitor wishes: the lane is drawn, the page is clean and nothing scrolls sideways`, async ({ page }, info) => {
    const w = watch(page);
    const res = await page.goto(url(room));
    expect(res!.status()).toBe(200);
    await expect(tiles(page)).toHaveCount(n);
    // With wishes, the line links to the newest whose drafts are ready (the twelve room's v12 is still drafting).
    const newest = { 1: 'v1', 3: 'v3', 12: 'v11' } as Record<number, string>;
    await expect(page.locator('[data-lane-line]')).toHaveText(n === 0 ? 'No visitor has made a wish yet.' : `${n} ${n === 1 ? 'wish' : 'wishes'} from visitors so far, drawn on the lane beneath the trunk. See the newest, ${newest[n]}`);
    if (n === 0) await expect(page.locator('[data-lane-empty]')).toBeVisible();
    else await expect(page.locator('[data-lane-empty]')).toHaveCount(0);
    expect(await selectedId(page)).toBe('n010');
    expect(await noSideScroll(page)).toBe(true);
    // The finding is the replay's, not the room's lane.
    await expect(page.locator('.finding')).toHaveText('Seven wishes on the trunk: 6 prices still standing, billed 17 times.');
    await page.waitForTimeout(400);
    expect(await violations(page)).toEqual([]);
    expect(w.problems).toEqual([]);
    // Screenshots at both widths, in both colour schemes (the project's), for the worst and the emptiest lane.
    if (room === 'twelve' || room === 'closed') await page.screenshot({ path: `shots/room-${n}-${info.project.name}.png`, fullPage: true });
  });
}

test('the served page carries the room\'s policy and not a byte of inline script or style', async ({ page, request }) => {
  const res = await page.request.get(url('twelve'));
  expect(res.status()).toBe(200);
  const csp = res.headers()['content-security-policy']!;
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain('media-src https://media.studionephele.com');
  expect(csp).toContain("font-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(res.headers()['cache-control']).toBe('private, no-store');
  const html = await res.text();
  expect(inlineContent(html)).toEqual([]);
  // The prompts and the arbiter's reasoning are never on the page.
  expect(html).not.toMatch(/SEEDED-PROMPT|SEEDED-REASONING/);
  void request;
});

test('exactly one live region, polite, on the whole page', async ({ page }) => {
  await page.goto(url('twelve'));
  expect(await page.locator('[aria-live], [role="status"], [role="alert"], [role="log"]').count()).toBe(1);
  await expect(page.locator('[data-status]')).toHaveAttribute('aria-live', 'polite');
  await page.locator('[data-plain-switch]').click();
  expect(await page.locator('[aria-live], [role="status"], [role="alert"], [role="log"]').count()).toBe(1);
});

test('selecting a tile plays its two drafts: the scrubber spans the longer, the shorter holds its last frame, the price tick sits at the reading', async ({ page }) => {
  const w = watch(page);
  await page.goto(url('twelve'));
  await tiles(page).first().scrollIntoViewIfNeeded();
  await tab(page).locator('[data-node="v001"]').click();
  expect(await selectedId(page)).toBe('v001');
  expect(new URL(page.url()).searchParams.get('w')).toBe('v001');
  await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText('Let the stairs go up for ever.');
  await expect(page.locator('.wish-head [data-for]:visible .meta')).toHaveText('A visitor’s wish · Visitors · accretes');
  const wished = page.locator('video[data-clip="wished"]');
  const billed = page.locator('video[data-clip="billed"]');
  await expect(wished).toHaveAttribute('src', /media\.studionephele\.com\/onewishdubplate\/room\/v001-wished-/);
  await expect(billed).toHaveAttribute('src', /media\.studionephele\.com\/onewishdubplate\/room\/v001-billed-/);
  await expect(wished).toHaveAttribute('poster', '/world/stills/n010-start.webp');
  await expect(billed).toHaveAttribute('poster', '/world/stills/n010-start.webp');
  await expect.poll(() => page.locator('[data-scrub]').evaluate((e) => Number((e as HTMLInputElement).max))).toBeGreaterThan(2.9);
  const max = await page.locator('[data-scrub]').evaluate((e) => Number((e as HTMLInputElement).max));
  expect(max).toBeLessThan(3.2);
  await expect(page.locator('[data-time]')).toContainText('of 3.0 s');
  // The reading said the price lands at 1 s: a third of the way along a 3 s range.
  const f = await page.locator('[data-scrub-wrap]').evaluate((e) => Number(getComputedStyle(e).getPropertyValue('--f')));
  expect(f).toBeCloseTo(1 / 3, 1);
  // Play: the wished draft ends at 2 s and holds; the billed one runs on to 3 s; the whole stops at the end.
  await page.locator('[data-play]').click();
  await expect.poll(() => wished.evaluate((v) => (v as HTMLVideoElement).ended || (v as HTMLVideoElement).currentTime > 1.95), { timeout: 8000 }).toBe(true);
  await expect.poll(() => billed.evaluate((v) => (v as HTMLVideoElement).currentTime), { timeout: 8000 }).toBeGreaterThan(2.1);
  expect(await wished.evaluate((v) => (v as HTMLVideoElement).paused || (v as HTMLVideoElement).ended)).toBe(true);
  await expect(page.locator('[data-play]')).toHaveText('Play', { timeout: 8000 });
  const end = await page.locator('[data-time]').textContent();
  expect(end).toMatch(/^3\.\d s of 3\.\d s$/);
  expect(await wished.evaluate((v) => Math.abs((v as HTMLVideoElement).currentTime - (v as HTMLVideoElement).duration) < 0.1)).toBe(true);
  // A second wish whose price lands at 2 s moves the tick; the bill and the reading follow.
  await tab(page).locator('[data-node="v008"]').click();
  await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText(/^Let the whole house breathe slowly/);
  expect(await page.locator('[data-scrub-wrap]').evaluate((e) => Number(getComputedStyle(e).getPropertyValue('--f')))).toBeCloseTo(2 / 3, 1);
  expect(w.problems).toEqual([]);
});

test('a visitor wish\'s bill, reading and provenance: the lane\'s ledger, the arbiter\'s words, no task ids or seeds', async ({ page }) => {
  await page.goto(url('twelve') + '?w=v002');
  expect(await selectedId(page)).toBe('v002');
  const bill = page.locator('[data-bill] [data-for]:visible');
  await expect(bill.locator('.meta')).toHaveText('Visitors, up to v2');
  // Seven wishes on the trunk up to n010, plus two visitor wishes: 9 on the lane.
  await expect(bill.locator('[data-figure="wishes"]')).toHaveText('9');
  await expect(bill.locator('[data-owing]')).toHaveCount(0);
  const reading = page.locator('[data-reading] [data-for]:visible');
  await expect(reading.locator('.reading-text')).toHaveText('The witness reads this wish, number 2: Make every door open onto a garden.');
  await expect(reading).toContainText('nearest');
  await expect(reading).not.toContainText('SEEDED-REASONING');
  await expect(reading.locator('[data-taken]')).toHaveCount(0);
  const prov = page.locator('[data-provenance] [data-for]:visible');
  await expect(prov).toContainText('Draft from the room');
  await expect(prov.locator('tr[data-lane="wished"] td[data-label="Seconds"]')).toHaveText('2');
  await expect(prov.locator('tr[data-lane="billed"] td[data-label="Seconds"]')).toHaveText('3');
  await expect(prov.locator('tr[data-lane="wished"] td[data-label="Credits"]')).toHaveText('24');
  await expect(prov.locator('tr[data-lane="billed"] td[data-label="Credits"]')).toHaveText('36');
  await expect(prov.locator('code.id')).toHaveCount(0);
  await expect(prov).not.toContainText(/seed|task id|sha256/i);
  // Canonical wishes are as they were.
  await tab(page).locator('[data-node="n003"]').click();
  await expect(page.locator('[data-provenance] [data-for]:visible code.id').first()).toBeVisible();
  await expect(page.locator('[data-reading] [data-for]:visible [data-taken]')).toBeVisible();
});

test('promoted, pending and failed wishes say so', async ({ page }) => {
  await page.goto(url('twelve'));
  const t3 = tab(page).locator('[data-node="v003"]');
  await expect(t3).toHaveAttribute('aria-label', /promoted as n011/);
  await expect(t3).toContainText('as n011');
  const t12 = tab(page).locator('[data-node="v012"]');
  await expect(t12).toContainText('drafting');
  await expect(t12).toHaveAttribute('aria-label', /drafts still rendering/);
  // A pending wish of someone else's holds its words back.
  await t12.click();
  await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText('A visitor’s wish, still being drawn');
  await expect(page.locator('[data-lane-note="wished"]')).toHaveText('Still rendering. This takes a minute or two.');
  await expect(page.locator('[data-reading] [data-for]:visible')).toContainText('appears when this wish’s drafts are ready');
  // A wish whose billed draft failed says so in plain words, and the draft that did render plays under the browser's controls.
  await tab(page).locator('[data-node="v004"]').click();
  await expect(page.locator('[data-lane-note="billed"]')).toHaveText('The “What it cost” draft did not render. Its credits still count.');
  await expect(page.locator('[data-lane-note="wished"]')).toBeHidden();
  await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('controls', '');
  await expect(page.locator('video[data-clip="billed"]')).not.toHaveAttribute('src', /.+/);
  await expect(page.locator('[data-play]')).toBeHidden();
  // The fork drops below the lane, from the wish it forks at.
  await expect(tab(page).locator('text', { hasText: /Fork at v9/ }).first()).toBeVisible();
});

test('keys walk from n010 past the Room branch into the lane, along it, and into a visitor fork', async ({ page }) => {
  await page.goto(url('twelve'));
  const { down, next } = await keyFor(page);
  await tab(page).locator('[aria-pressed="true"]').focus();
  const pick = async (id: string) => { await page.keyboard.press('Enter'); expect(await selectedId(page), id).toBe(id); };
  // Room (b4, the promoted n011) opens at n010 too, and is canonical: its lane comes first, the visitors' lane beneath it.
  await page.keyboard.press(down); await pick('n011');
  await page.keyboard.press(down); await pick('v001');
  await page.keyboard.press(next); await pick('v002');
  for (const id of ['v003', 'v004', 'v005', 'v006', 'v007', 'v008']) { await page.keyboard.press(next); await pick(id); }
  // v008 is the lane's head; the fork (v009) drops from it.
  await page.keyboard.press(down); await pick('v009');
  await page.keyboard.press(next); await pick('v010');
  await page.keyboard.press('Home'); await pick('n001');
});

test('the closed room says so and takes no wish', async ({ page }) => {
  await page.goto(url('closed'));
  await expect(page.locator('[data-left-line]')).toHaveText('The room is closed for now.');
  await expect(page.locator('#wb-text')).toBeDisabled();
  await expect(page.locator('[data-submit]')).toBeDisabled();
});

test('every refusal line shows for its code, in the one live region, and an unknown code shows nothing', async ({ page }) => {
  const { MESSAGES } = await import("../src/lib/room/messages");
  for (const [code, message] of Object.entries(MESSAGES)) {
    await page.goto(url('one', `/room?e=${code}`));
    await expect(page.locator('[data-status]')).toHaveText(message);
  }
  await page.goto(url('one', '/room?e=visitor_day'));
  await expect(page.locator('[data-status]')).toHaveText("You have made today's two wishes. Come back tomorrow.");
  await page.goto(url('one', '/room?e=%3Cb%3Ex%3C%2Fb%3E'));
  await expect(page.locator('[data-status]')).toHaveText('');
});

test('a request with no Access token is turned away, and a forged token too', async ({ playwright }) => {
  const anon = await playwright.request.newContext();
  const res = await anon.get(url('one'));
  expect(res.status()).toBe(401);
  expect(await res.text()).toContain('This room is for invitees.');
  const api = await anon.get(url('one', '/api/room'));
  expect(api.status()).toBe(401);
  const forged = await playwright.request.newContext({ extraHTTPHeaders: { 'cf-access-jwt-assertion': 'eyJhbGciOiJSUzI1NiJ9.e30.AAAA' } });
  expect((await forged.get(url('one'))).status()).toBe(401);
  expect(res.headers()['content-security-policy']).toContain("script-src 'self'");
});

test('the row tab stops growing: the clips stay near the first screen and the selected wish is always in view (decision 3, Phase 7)', async ({ page }, info) => {
  test.skip(!info.project.name.startsWith('desktop'), 'the row tab and its cap are for 1100 px and up');
  // The twelve room: the real world's five lanes, the visitors' lane and its forks.
  const inPane = async (id: string) => {
    const pane = (await page.locator('[data-tab-draw]').boundingBox())!;
    const box = (await tab(page).locator(`[data-node="${id}"] .frame`).boundingBox())!;
    expect(box.y, `${id} top`).toBeGreaterThanOrEqual(pane.y - 1);
    expect(box.y + box.height, `${id} bottom`).toBeLessThanOrEqual(pane.y + pane.height + 1);
    expect(box.x, `${id} left`).toBeGreaterThanOrEqual(pane.x - 1);
    expect(box.x + box.width, `${id} right`).toBeLessThanOrEqual(pane.x + pane.width + 1);
  };
  for (const w of ['', '?w=v010', '?w=v012', '?w=n001', '?w=n011']) {
    await page.goto(url('twelve') + w);
    const draw = page.locator('[data-tab-draw]');
    expect(await draw.evaluate((e) => e.scrollHeight > e.clientHeight), 'the drawing scrolls inside itself').toBe(true);
    expect((await draw.boundingBox())!.height).toBeLessThanOrEqual(384 + 1);
    expect((await page.locator('[data-player]').boundingBox())!.y, `player top ${w}`).toBeLessThan(800);
    await inPane((await selectedId(page))!);
  }
  // The summary line's link selects the lane's newest ready wish in place, and the tab brings it into view.
  await page.goto(url('twelve'));
  const newest = page.locator('[data-lane-line] a[data-select]');
  await expect(newest).toHaveText('See the newest, v11');
  await newest.click();
  expect(await selectedId(page)).toBe('v011');
  expect(new URL(page.url()).searchParams.get('w')).toBe('v011');
  await inPane('v011');
  // Keys walk the lane and the pane follows.
  await tab(page).locator('[aria-pressed="true"]').focus();
  await page.keyboard.press('Home'); await page.keyboard.press('Enter');
  await inPane('n001');
});
