import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { FAKES_PORT } from '../tools/e2e-fakes.ts';
import { portOf } from '../tools/e2e-servers.ts';
import type { Scenario } from '../tools/e2e-seed.ts';
import { accessToken, HEADER } from './auth.ts';

export { expect };

const fixture = (n: string) => readFileSync(new URL(`../e2e/fixtures/${n}`, import.meta.url));
const clips = { wished: fixture('draft-2s.mp4'), billed: fixture('draft-3s.mp4'), replay: fixture('clip.mp4') };

export const url = (room: Scenario, path = '/room'): string => `http://localhost:${portOf(room)}${path}`;
/** An address no other test uses, per test and per project, so visitors never share a day's readings. */
export const email = (who: string, project: string): string => `${who}+${project}@e2e.test`;

/** Serves a clip with range support, as the media host does. */
function serve(body: Buffer) {
  return async (route: import('@playwright/test').Route) => {
    const range = route.request().headers()['range'];
    const m = range ? /bytes=(\d+)-(\d*)/.exec(range) : null;
    if (!m) return route.fulfill({ status: 200, body, headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': String(body.length) } });
    const start = Number(m[1]);
    const end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
    return route.fulfill({ status: 206, body: body.subarray(start, end + 1), headers: { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': String(end - start + 1) } });
  };
}

export interface Watch { problems: string[]; csp: string[] }
/** Console errors and warnings, page errors, failed responses and CSP violations, collected from now on. */
export function watch(page: Page, ignoreStatus: number[] = []): Watch {
  const w: Watch = { problems: [], csp: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') w.problems.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => w.problems.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400 && !ignoreStatus.includes(r.status())) w.problems.push(`${r.status()} ${r.url()}`); });
  return w;
}

/** Fixtures: the visitor's own address (per test), the media host answered from local clips, and the CSP violations the page reports. */
export const test = base.extend<{ who: string; page: Page }>({
  who: [async ({}, use, info) => use(email(info.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40), info.project.name)), { auto: false }],
  page: async ({ page, who }, use) => {
    await page.context().setExtraHTTPHeaders({ [HEADER]: await accessToken(who) });
    await page.addInitScript(() => {
      (window as unknown as { __csp: string[] }).__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    await page.route('https://media.studionephele.com/**', (route) => {
      const u = route.request().url();
      return serve(u.includes('/room/') ? (u.includes('-wished-') ? clips.wished : clips.billed) : clips.replay)(route);
    });
    await use(page);
  },
});

export const violations = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

/** What the fake Anthropic and Runway have been asked since the last reset. */
export async function calls(): Promise<{ anthropic: { wish: string }[]; runway: { duration: number; image: boolean; seed: number | null; ratio: string | null; model: string | null }[] }> {
  return (await fetch(`http://127.0.0.1:${FAKES_PORT}/_calls`)).json() as never;
}

export const tab = (page: Page) => page.locator('svg.tab-svg:visible');
export const tiles = (page: Page) => tab(page).locator('[data-node^="v"]');
export const selectedId = (page: Page) => tab(page).locator('[aria-pressed="true"]').getAttribute('data-node');
export const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
