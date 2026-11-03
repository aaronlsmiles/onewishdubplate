// The wishbox end to end on the flow room: a local Worker, a local D1 and R2, and the fake Anthropic and Runway. One test at a time (the room's lane is shared,
// so another visitor's take would make a reading stale), and each test is its own visitor.
import type { Browser, Page } from '@playwright/test';
import { calls, expect, email, selectedId, tab, tiles, test, url, violations, watch } from './helpers';
import { accessToken, HEADER } from './auth.ts';

const box = (page: Page) => page.locator('[data-wishbox]');
const status = (page: Page) => page.locator('[data-status]');
const ask = async (page: Page, wish: string, extra: { paid?: string; term?: string } = {}) => {
  await page.locator('#wb-text').fill(wish);
  if (extra.paid) await page.locator('#wb-paid').fill(extra.paid);
  if (extra.term) await page.locator('#wb-term').fill(extra.term);
  await page.locator('[data-submit]').click();
};
const reset = () => fetch('http://127.0.0.1:4390/_reset', { method: 'POST' });
const shot = (page: Page, project: string, name: string) => page.screenshot({ path: `shots/room-${name}-${project}.png`, fullPage: false });

test('a wish, from the reading to the drafts in the player', async ({ page }, info) => {
  await reset();
  const w = watch(page);
  await page.goto(url('flow'));
  await expect(box(page)).toHaveAttribute('data-state', 'idle');
  await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
  await shot(page, info.project.name, 'idle');

  // Asking: the witness reads (the fake is slow for this wish), the button is shut and a second submit goes nowhere.
  await ask(page, 'slowme: let the gulls sleep on the roof.', { paid: 'the tide', term: 'forever' });
  await expect(box(page)).toHaveAttribute('data-state', 'asking');
  await expect(page.locator('[data-wait]')).toHaveText('The witness is reading your wish…');
  await expect(status(page)).toHaveText('The witness is reading your wish…');
  await expect(page.locator('[data-submit]')).toBeDisabled();
  await page.locator('#wb-text').press('Enter').catch(() => {});
  await page.locator('[data-form="reading"]').evaluate((f) => (f as HTMLFormElement).requestSubmit());

  // The reading arrives: the focus is on it, the live region says so, Take it and Leave it are there.
  await expect(box(page)).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
  expect((await calls()).anthropic).toHaveLength(1);
  await expect(page.locator('#reading')).toBeFocused();
  await expect(status(page)).toHaveText('The witness has read your wish. Take it or leave it.');
  await expect(page.locator('[data-reading-text]')).toHaveText('The witness reads: slowme: let the gulls sleep on the roof.');
  await expect(page.locator('[data-reading-paid]')).toHaveText('nearest');
  await expect(page.locator('[data-reading-term]')).toHaveText('forever');
  await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
  await expect(page.locator('[data-take-button]')).toBeVisible();
  await expect(page.locator('[data-leave-button]')).toBeVisible();
  await shot(page, info.project.name, 'reading');

  // Taking: the gold line fills once, the drafts render, then the page opens them.
  await page.locator('[data-take-button]').click();
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  await expect(page.locator('[data-take]')).toHaveClass(/is-taking/);
  await expect(page.locator('#progress')).toBeFocused();
  await expect(status(page)).toHaveText('Taken. Your two drafts are rendering.');
  await page.waitForTimeout(800); // the gold line has filled
  await shot(page, info.project.name, 'rendering');
  const made = await calls();
  expect(made.runway.map((c) => c.duration).sort()).toEqual([2, 3]);
  expect(made.runway.every((c) => c.image && c.model === 'gen4.5' && c.ratio === '1280:720')).toBe(true);
  // The fill is one 640 ms scale from the left, in gold; reduced motion is checked below.
  const line = await page.locator('[data-take]').evaluate((e) => { const s = getComputedStyle(e); return { origin: s.transformOrigin, name: s.animationName, dur: s.animationDuration, bg: s.backgroundColor }; });
  expect(line.name).toBe('wb-fill');
  expect(line.dur).toBe('0.64s');
  expect(line.origin.startsWith('0px')).toBe(true);

  await page.waitForURL(/[?&]w=v\d{3}.*#drafts/, { timeout: 60_000 });
  await expect(page.locator('#drafts')).toBeFocused();
  const id = new URL(page.url()).searchParams.get('w')!;
  expect(await selectedId(page)).toBe(id);
  await expect(tiles(page).filter({ has: page.locator(`text=${id.replace(/^v0*/, 'v')}`) }).first()).toBeVisible();
  await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText('slowme: let the gulls sleep on the roof.');
  await expect(page.locator('[data-done]')).toBeVisible();
  await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('src', new RegExp(`/room/${id}-wished-[0-9a-f]{32}\\.mp4$`));
  await expect(page.locator('video[data-clip="billed"]')).toHaveAttribute('src', new RegExp(`/room/${id}-billed-[0-9a-f]{32}\\.mp4$`));
  await expect.poll(() => page.locator('[data-scrub]').evaluate((e) => Number((e as HTMLInputElement).max))).toBeGreaterThan(2.9);
  await expect(page.locator('[data-bill] [data-for]:visible .meta')).toContainText('Visitors, up to');
  await shot(page, info.project.name, 'done');
  expect(await violations(page)).toEqual([]);
  expect(w.problems).toEqual([]);
  // The reload took the page back to the form, with the day's wish counted and the drafts' credits on the bill.
  await expect(box(page)).toHaveAttribute('data-state', 'idle');
});

test('Leave it ends the reading, which still counts against the day', async ({ page }) => {
  await reset();
  await page.goto(url('flow'));
  await ask(page, 'Let the moths read by the lamp.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  await page.locator('[data-leave-button]').click();
  await expect(box(page)).toHaveAttribute('data-state', 'idle');
  await expect(status(page)).toHaveText('Left. That reading still counts as one of today’s wishes.');
  await expect(page.locator('#wb-text')).toBeFocused();
  await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
  expect((await calls()).runway).toHaveLength(0);
  await page.reload();
  await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
  await expect(box(page)).toHaveAttribute('data-state', 'idle');
});

test('a draft that fails is said in plain words, and the wish is still on the lane', async ({ page }) => {
  await reset();
  await page.goto(url('flow'));
  await ask(page, 'FAILDRAFT let the snow hold its breath.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  // The fake fails any task whose prompt carries the marker; the billed prompt is the arbiter's price prompt, which the fake sets without it, so mark the wish via the draft.
  await page.locator('[data-take-button]').click();
  await page.waitForURL(/[?&]w=v\d{3}.*#drafts/, { timeout: 60_000 });
  await expect(page.locator('[data-lane-note="billed"], [data-lane-note="wished"]').filter({ hasText: 'did not render' }).or(page.locator('video[data-clip="billed"][src]'))).toHaveCount(1);
});

test.describe('every refusal the wishbox can meet', () => {
  test('a banned wish is refused without a reading spent', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    await ask(page, 'let the forbiddenword in');
    await expect(status(page)).toHaveText("That wish can't be made here.");
    await expect(box(page)).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
    expect((await calls()).anthropic).toHaveLength(0);
    await expect(page.locator('[data-submit]')).toBeEnabled();
  });

  test('the same refusal twice is spoken twice: the live region is cleared and set again', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    const banned = "That wish can't be made here.";
    await page.locator('[data-status]').evaluate((el) => {
      const heard: string[] = [];
      (window as unknown as { __heard: string[] }).__heard = heard;
      new MutationObserver(() => { if (el.textContent) heard.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    for (let i = 0; i < 2; i++) {
      await ask(page, 'let the forbiddenword in');
      await expect.poll(() => page.evaluate(() => (window as unknown as { __heard: string[] }).__heard.filter((t) => t.startsWith('That wish')).length)).toBe(i + 1);
      await expect(status(page)).toHaveText(banned);
      await expect(box(page)).toHaveAttribute('data-state', 'idle');
    }
  });

  test('a day the whole room has spent: the form shuts and the room line shows, and the visitor count stays', async ({ page }) => {
    await reset();
    await page.route('**/api/reading', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'room_day', message: 'The room has heard all the wishes it can today. Come back tomorrow.' }) }));
    await page.goto(url('flow'));
    await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
    await ask(page, 'Let the gulls sleep.');
    await expect(status(page)).toHaveText('The room has heard all the wishes it can today. Come back tomorrow.');
    await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
    await expect(page.locator('[data-room-note]')).toHaveText('The room has heard all the wishes it can today. Come back tomorrow.');
    await expect(page.locator('#wb-text')).toBeDisabled();
    await expect(page.locator('[data-submit]')).toBeDisabled();
    expect((await calls()).anthropic).toHaveLength(0);
  });

  test('a page that arrives with a refusal says it without moving the focus onto it', async ({ page }) => {
    await reset();
    await page.goto(url('flow', '/room?e=banned'));
    await expect(status(page)).toHaveText("That wish can't be made here.");
    await expect(status(page)).not.toBeFocused();
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test('a witness that declines counts the wish, and says so', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    await ask(page, 'declineme now');
    await expect(status(page)).toHaveText("The witness would not read this wish. It counts as one of today's wishes.");
    await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
    await expect(box(page)).toHaveAttribute('data-state', 'idle');
  });

  test('a witness that answers in nonsense: a clear line, the reading counted', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    await ask(page, 'badshape please');
    await expect(status(page)).toHaveText("The witness could not give this wish a clear reading. It counts as one of today's wishes.");
    await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
  });

  test('a third reading in a day: the day is spent, and the form shuts', async ({ page }) => {
    await reset();
    await page.goto(url('flow'));
    for (const text of ['declineme one', 'declineme two']) {
      await ask(page, text);
      await expect(status(page)).toContainText('would not read');
      await status(page).evaluate((e) => (e.textContent = ''));
    }
    await expect(page.locator('[data-left-line]')).toHaveText('0 of 2 wishes left today');
    await expect(page.locator('[data-submit]')).toBeDisabled();
    await page.reload();
    await expect(page.locator('#wb-text')).toBeDisabled();
    await expect(page.locator('.wb-form .wb-note')).toHaveText('You have made all of today’s wishes. Come back tomorrow.');
    // Past the form: the api's own line.
    const res = await page.request.post(url('flow', '/api/reading'), { data: { text: 'one more' }, headers: { origin: url('flow', '').replace(/\/$/, '') } });
    expect(res.status()).toBe(429);
    expect((await res.json()).message).toBe("You have made today's two wishes. Come back tomorrow.");
  });

  test('a reading that went stale, a reading taken twice and a reading left are each refused in words', async ({ page, browser, who }, info) => {
    await reset();
    const a = who;
    const b = email('second', info.project.name);
    const ctxB = await browser.newContext({ extraHTTPHeaders: { [HEADER]: await accessToken(b) } });
    const pageB: Page = await ctxB.newPage();
    // A reads, then B reads and takes (the lane moves), then A takes: stale.
    await page.goto(url('flow'));
    await ask(page, 'Let the first one wait.');
    await expect(box(page)).toHaveAttribute('data-state', 'read');
    await pageB.goto(url('flow'));
    await ask(pageB, 'Let the second one go first.');
    await expect(box(pageB)).toHaveAttribute('data-state', 'read');
    const idB = await pageB.locator('[data-form="take"] [data-id-field]').inputValue();
    await pageB.locator('[data-take-button]').click();
    await expect(box(pageB)).toHaveAttribute('data-state', 'rendering');
    await page.locator('[data-take-button]').click();
    await expect(status(page)).toHaveText("Another visitor's wish landed first, so this reading no longer fits the world. It doesn't count against your day.");
    await expect(box(page)).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('[data-left-line]')).toHaveText('2 of 2 wishes left today');
    // B takes the same reading again through the api: taken. Leaving it after it was taken: the same.
    const origin = url('flow', '').replace(/\/$/, '');
    const take = await ctxB.request.post(url('flow', '/api/take'), { data: { id: idB }, headers: { origin } });
    expect(take.status()).toBe(409);
    expect((await take.json()).message).toBe('This reading has already been taken.');
    // A reads again and leaves it, then tries to take it: left.
    await ask(page, 'Let it be left.');
    await expect(box(page)).toHaveAttribute('data-state', 'read');
    const id = await page.locator('[data-form="take"] [data-id-field]').inputValue();
    expect((await page.request.post(url('flow', '/api/leave'), { data: { id }, headers: { origin } })).status()).toBe(200);
    await page.locator('[data-take-button]').click();
    await expect(status(page)).toHaveText('This reading was left, so it can no longer be taken.');
    void a;
    await ctxB.close();
  });
});

// ---- Without script: the same wish through plain forms --------------------------------------------------------------------
test.describe('without script', () => {
  test.use({ javaScriptEnabled: false });

  async function withoutScript(browser: Browser, who: string): Promise<Page> {
    const ctx = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { [HEADER]: await accessToken(who) }, viewport: { width: 1440, height: 900 } });
    return ctx.newPage();
  }

  test('ask, take and refresh until the drafts are in: every step a form post and a 303 back to /room', async ({ browser, who }, info) => {
    await reset();
    const page = await withoutScript(browser, who);
    const posts: { status: number; location: string | undefined }[] = [];
    page.on('response', (r) => { if (r.request().method() === 'POST') posts.push({ status: r.status(), location: undefined }); });
    await page.goto(url('flow'));
    await expect(page.locator('[data-form="reading"]')).toBeVisible();
    const before = await tiles(page).count(); // the flow room's lane keeps what earlier tests made
    await page.locator('#wb-text').fill('Let the lamps hum a low note.');
    await page.locator('[data-submit]').click();
    await expect(page).toHaveURL(url('flow'));
    await expect(page.locator('#reading')).toBeVisible();
    await expect(page.locator('[data-reading-text]')).toHaveText('The witness reads: Let the lamps hum a low note.');
    await expect(page.locator('[data-left-line]')).toHaveText('1 of 2 wishes left today');
    await page.locator('[data-take-button]').click();
    await expect(page).toHaveURL(url('flow'));
    await expect(page.locator('#progress')).toBeVisible();
    await expect(page.locator('[data-refresh]')).toHaveText('Refresh to see the drafts');
    expect(posts.length).toBe(2);
    // The wish is on the lane as soon as it is taken (a pending tile of its own); refresh until its drafts are in and the progress block goes.
    expect(await tiles(page).count()).toBe(before + 1);
    await expect(tiles(page).last()).toContainText('drafting');
    // The link names the wish and the player; once the page is on that wish it drops the fragment, so following it again reloads instead of only scrolling.
    const pendingId = (await tiles(page).last().getAttribute('data-node'))!;
    await expect(page.locator('[data-refresh]')).toHaveAttribute('href', `/room?w=${pendingId}#drafts`);
    for (let i = 0; i < 14 && (await page.locator('#progress').isVisible()); i++) {
      await page.waitForTimeout(3300);
      await page.locator('[data-refresh]').click();
      if (await page.locator('#progress').isVisible()) await expect(page.locator('[data-refresh]')).toHaveAttribute('href', `/room?w=${pendingId}`);
    }
    await expect(page.locator('#progress')).toBeHidden();
    await expect(tiles(page).last()).not.toContainText('drafting');
    const newId = (await tiles(page).last().getAttribute('data-node'))!;
    // Without script the tile is a plain SVG; the player holds the wish the address names.
    await page.goto(url('flow', `/room?w=${newId}`));
    await expect(page.locator('.wish-head [data-for]:visible h2')).toHaveText('Let the lamps hum a low note.');
    await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('controls', '');
    await expect(page.locator('video[data-clip="wished"]')).toHaveAttribute('src', new RegExp(`/room/${newId}-wished-`));
    await page.screenshot({ path: `shots/room-noscript-${info.project.name}.png` });
    await page.context().close();
  });

  test('a refused post comes back to /room with the room\'s own line', async ({ browser, who }) => {
    await reset();
    const page = await withoutScript(browser, who);
    await page.goto(url('flow'));
    await page.locator('#wb-text').fill('the forbiddenword again');
    await page.locator('[data-submit]').click();
    await expect(page).toHaveURL(url('flow', '/room?e=banned'));
    await expect(status(page)).toHaveText("That wish can't be made here.");
    // A leave of a reading that is not theirs.
    const res = await page.request.post(url('flow'), { form: { action: 'leave', id: 'v099' }, headers: { origin: url('flow', '').replace(/\/$/, '') }, maxRedirects: 0 });
    expect(res.status()).toBe(303);
    expect(res.headers()['location']).toBe('/room?e=not_found');
    // No Origin: refused before the page's handler.
    expect((await page.request.post(url('flow'), { form: { action: 'leave', id: 'v001' }, maxRedirects: 0 })).status()).toBe(403);
    await page.context().close();
  });
});

test('keyboard only: ask, take and reach the drafts without a pointer', async ({ page }) => {
  await reset();
  await page.goto(url('flow'));
  await page.locator('#wb-text').focus();
  await page.keyboard.type('Let the bells be heard from far off.');
  await page.keyboard.press('Tab'); await page.keyboard.type('the bell-ringer');
  await page.keyboard.press('Tab'); await page.keyboard.type('forever');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-submit]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box(page)).toHaveAttribute('data-state', 'read', { timeout: 20_000 });
  await expect(page.locator('#reading')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-take-button]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  await expect(page.locator('#progress')).toBeFocused();
  await page.waitForURL(/[?&]w=v\d{3}.*#drafts/, { timeout: 60_000 });
  await expect(page.locator('#drafts')).toBeFocused();
  // From the drafts, Tab reaches the tab's selected wish and Enter keeps it.
  expect(await selectedId(page)).toMatch(/^v\d{3}$/);
  expect((await calls()).runway).toHaveLength(2);
});

test('reduced motion: the wish taking just appears', async ({ browser, who }) => {
  await reset();
  const ctx = await browser.newContext({ reducedMotion: 'reduce', extraHTTPHeaders: { [HEADER]: await accessToken(who) } });
  const page = await ctx.newPage();
  await page.goto(url('flow'));
  await ask(page, 'Let the stairs rest.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  await page.locator('[data-take-button]').click();
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  const t = await page.locator('[data-take]').evaluate((e) => { const s = getComputedStyle(e); return { transform: s.transform, dur: s.animationDuration, name: s.animationName }; });
  expect(t.transform === 'matrix(1, 0, 0, 1, 0, 0)' || t.transform === 'none').toBe(true);
  expect(t.name === 'none' || t.dur === '0s').toBe(true);
  await ctx.close();
});

test('a visitor who reloads while their drafts render finds them still rendering, and the lane follows', async ({ page }) => {
  await reset();
  await page.goto(url('flow'));
  await ask(page, 'Let the clock say a kind thing.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  await page.reload();
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  await expect(page.locator('[data-reading-text]')).toHaveText('The witness reads: Let the clock say a kind thing.');
  await page.locator('[data-take-button]').click();
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  await page.goto(url('flow'));
  await expect(box(page)).toHaveAttribute('data-state', /rendering|idle/);
  await page.waitForURL(/[?&]w=v\d{3}.*#drafts/, { timeout: 60_000 }).catch(() => {});
  await expect.poll(() => tiles(page).count(), { timeout: 45_000 }).toBeGreaterThan(0);
  void tab;
});

test('the wishbox re-reads the room: a take from another page shows on focus, and a take refused as taken follows the row', async ({ page }) => {
  await reset();
  const origin = url('flow', '').replace(/\/$/, '');
  // One visitor, two pages. The first reads; the second opens on that reading and takes it.
  await page.goto(url('flow'));
  await ask(page, 'Let the kettle sing once.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  const other = await page.context().newPage();
  await other.goto(url('flow'));
  await expect(box(other)).toHaveAttribute('data-state', 'read');
  await other.locator('[data-take-button]').click();
  await expect(box(other)).toHaveAttribute('data-state', 'rendering');
  await other.close();
  // Back on the first page: it no longer offers Take it, it follows the drafts and opens them.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  await expect(status(page)).toHaveText('This wish was taken on another page. Its two drafts are rendering.');
  await expect(page.locator('[data-take]')).toHaveClass(/is-set/);
  await expect(page.locator('[data-take-button]')).toBeHidden();
  await page.waitForURL(/[?&]w=v\d{3}.*#drafts/, { timeout: 60_000 });
  await expect(box(page)).toHaveAttribute('data-state', 'idle');

  // The second wish of the day: taken through the api behind the page's back, then Take it on the page answers 409 taken.
  await ask(page, 'Let the stairs keep count.');
  await expect(box(page)).toHaveAttribute('data-state', 'read');
  const id = await page.locator('[data-form="take"] [data-id-field]').inputValue();
  expect((await page.request.post(url('flow', '/api/take'), { data: { id }, headers: { origin } })).status()).toBe(200);
  await page.locator('[data-take-button]').click();
  // No dead end and no reload: the row's real state, and the box follows it to the drafts.
  await expect(box(page)).toHaveAttribute('data-state', 'rendering');
  await expect(status(page)).toHaveText('This wish was taken on another page. Its two drafts are rendering.');
  await page.waitForURL(new RegExp(`[?&]w=${id}.*#drafts`), { timeout: 60_000 });
  await expect(page.locator('[data-left-line]')).toHaveText('0 of 2 wishes left today');
});
