import { test as base, expect } from '@playwright/test';

// The one test that uses the real media host, with no routing: the clips load and play from where the page says they live.
base('live smoke: a real clip loads from the media host and plays', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => [...document.querySelectorAll('video')].every((v) => v.readyState >= 1), null, { timeout: 30_000 });
  const durations = await page.evaluate(() => [...document.querySelectorAll('video')].map((v) => v.duration));
  for (const d of durations) expect(d).toBeGreaterThan(4);
  await page.locator('[data-play]').click();
  await expect.poll(() => page.evaluate(() => document.querySelector('video')!.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.5);
});
