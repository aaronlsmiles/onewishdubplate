import { ledgerAt } from '@owd/engine/apply';
import { expect, test, world } from './helpers';

const num = (s: string | null) => Number((s ?? '').replace(/,/g, ''));

test('the bill equals ledgerAt for every wish, rendered and read back from the page', async ({ page }) => {
  await page.goto('/');
  for (const n of world.nodes) {
    await page.locator(`svg:visible [data-node="${n.id}"]`).click();
    const bill = page.locator(`[data-bill] [data-for="${n.id}"]`);
    await expect(bill).toBeVisible();
    const expected = ledgerAt(world, n.id);
    for (const key of ['wishes', 'standing', 'charge_wishes', 'credits'] as const) {
      expect(num(await bill.locator(`[data-figure="${key}"]`).textContent()), `${n.id} ${key}`).toBe(expected[key]);
    }
    expect(await bill.locator('[data-standing]').count(), `${n.id} standing list`).toBe(expected.standing);
    // Only this wish's bill, reading and provenance are visible.
    for (const section of ['[data-bill]', '[data-reading]', '[data-provenance]']) {
      expect(await page.locator(`${section} [data-for]:visible`).count()).toBe(1);
    }
  }
});

test('Opens owing appears on n006, n008, n009 and n011 (the first wish on Room) only, with the parent branch’s ledger at the fork', async ({ page }) => {
  await page.goto('/');
  const seen: string[] = [];
  for (const n of world.nodes) {
    await page.locator(`svg:visible [data-node="${n.id}"]`).click();
    const owing = page.locator(`[data-bill] [data-for="${n.id}"] [data-owing]`);
    if ((await owing.count()) === 0) continue;
    seen.push(n.id);
    const b = world.branches.find((x) => x.id === n.branch)!;
    const from = world.nodes.find((x) => x.id === b.from_node)!;
    const expected = ledgerAt(world, from.id);
    for (const key of ['wishes', 'standing', 'charge_wishes', 'credits'] as const) {
      expect(num(await owing.locator(`[data-owing-figure="${key}"]`).textContent()), `${n.id} ${key}`).toBe(expected[key]);
    }
  }
  expect(seen).toEqual(['n006', 'n008', 'n009', 'n011']);
});

test('Taken from marks words that are in the wish, and the reading is the arbiter’s own', async ({ page }) => {
  await page.goto('/');
  for (const n of world.nodes) {
    await page.locator(`svg:visible [data-node="${n.id}"]`).click();
    const reading = page.locator(`[data-reading] [data-for="${n.id}"]`);
    const marked = await reading.locator('[data-taken] mark').textContent();
    expect(n.wish.text.toLowerCase()).toContain((marked ?? '').toLowerCase());
    expect(marked?.toLowerCase()).toBe(n.arbiter.price.taken_from.toLowerCase());
    await expect(reading.locator('.reading-text')).toHaveText(n.arbiter.reading);
    await expect(reading.locator('.reasoning')).toHaveText(n.arbiter.reasoning);
  }
});

test('Provenance is a real table, and only identifiers are set in the mono face', async ({ page }) => {
  await page.goto('/');
  const table = page.locator('[data-provenance] [data-for]:visible table');
  await expect(table.locator('tbody tr')).toHaveCount(2); // one row per lane
  await expect(table.locator('thead th')).toHaveCount(7);
  const rogue = await page.evaluate(() =>
    [...document.querySelectorAll('body *')].filter((el) => {
      const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim() !== '');
      return own && getComputedStyle(el).fontFamily.includes('Geist Mono') && !el.matches('code.id');
    }).map((el) => el.tagName),
  );
  expect(rogue).toEqual([]);
});

test('the "Taken from" underline is ink (the text colour), never gold', async ({ page }) => {
  await page.goto('/');
  const c = await page.locator('[data-reading] [data-for]:visible mark').first().evaluate((m) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--gold-line)';
    document.body.append(probe);
    const gold = getComputedStyle(probe).color;
    probe.remove();
    return { line: getComputedStyle(m).textDecorationColor, ink: getComputedStyle(document.body).color, gold };
  });
  expect(c.line).toBe(c.ink);
  expect(c.line).not.toBe(c.gold);
});
