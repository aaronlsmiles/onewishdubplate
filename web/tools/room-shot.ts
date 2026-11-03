// Screenshots of the local room for design passes (Phase 7): signs in with the e2e test key and answers the media host from the
// local fixtures, as the room e2e does. Needs `npm run build:e2e && node tools/e2e-setup.ts` and the scenario's server running.
// Usage: node tools/room-shot.ts <port> <out-dir> [width] [height] [light|dark] [path] [--full]
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { accessToken, HEADER } from '../e2e-room/auth.ts';

const [port = '4403', out = 'shots/room', w = '1440', h = '900', scheme = 'light', path = '/room'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const full = process.argv.includes('--full');
const fixture = (n: string) => readFileSync(new URL(`../e2e/fixtures/${n}`, import.meta.url));
const clips = { wished: fixture('draft-2s.mp4'), billed: fixture('draft-3s.mp4'), replay: fixture('clip.mp4') };

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(h) }, colorScheme: scheme as 'light' | 'dark', extraHTTPHeaders: { [HEADER]: await accessToken('designer@e2e.test') } });
const page = await ctx.newPage();
const problems: string[] = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`); });
await page.route('https://media.studionephele.com/**', (route) => {
  const u = route.request().url();
  const body = u.includes('/room/') ? (u.includes('-wished-') ? clips.wished : clips.billed) : u.endsWith('.mp4') ? clips.replay : null;
  return body ? route.fulfill({ status: 200, body, headers: { 'content-type': 'video/mp4' } }) : route.continue();
});
await page.goto(`http://localhost:${port}${path}`, { waitUntil: 'networkidle' });
const file = join(out, `room-${port}-${w}-${scheme}${full ? '-full' : ''}.png`);
await page.screenshot({ path: file, fullPage: full });
const metrics = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
  playerTop: Math.round(document.querySelector('.player, [data-player]')?.getBoundingClientRect().top ?? -1),
  tabHeight: Math.round(document.querySelector('.tab-card, .tab')?.getBoundingClientRect().height ?? -1),
}));
console.log(JSON.stringify({ file, metrics, problems }));
await browser.close();
