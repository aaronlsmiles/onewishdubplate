import { expect, test } from './helpers';

test('the frame loads clean, fits the viewport and switches theme', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (r.url().startsWith('http://localhost') && r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'One Wish Dubplate' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.emulateMedia({ colorScheme: 'light' });
  const toggle = page.locator('[data-theme-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(errors).toEqual([]);
});

test('the top bar sits on the same column as the page', async ({ page }) => {
  await page.goto('/');
  const left = (sel: string) => page.locator(sel).first().evaluate((el) => el.getBoundingClientRect().left);
  const right = (sel: string) => page.locator(sel).first().evaluate((el) => el.getBoundingClientRect().right);
  expect(Math.abs((await left('.brand')) - (await left('h1')))).toBeLessThanOrEqual(1);
  expect(Math.abs((await right('[data-theme-toggle]')) - (await right('.tab')))).toBeLessThanOrEqual(1);
});
