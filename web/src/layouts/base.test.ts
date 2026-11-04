import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Base from './Base.astro';
import { indexable } from '../lib/robots';

const render = async () => (await AstroContainer.create()).renderToString(Base, { slots: { default: '<p>body</p>' } });
const robots = (html: string) => (html.match(/<meta[^>]*name="robots"[^>]*>/g) ?? []);

afterEach(() => vi.unstubAllEnvs());

describe('who decides whether the replay page is indexable (lib/robots.ts)', () => {
  it('only the production stage build is', () => {
    expect(indexable('production')).toBe(true);
    for (const s of ['staging', 'local', '', undefined, 'Production', 'prod', 'production ']) expect(indexable(s), String(s)).toBe(false);
  });
});

describe('the replay page\'s robots meta (layouts/Base.astro)', () => {
  it('is noindex in the default build: no stage set', async () => {
    vi.stubEnv('PUBLIC_OWD_STAGE', '');
    expect(robots(await render())).toEqual(['<meta name="robots" content="noindex">']);
  });
  it.each(['local', 'staging'])('is noindex in a %s build', async (stage) => {
    vi.stubEnv('PUBLIC_OWD_STAGE', stage);
    expect(robots(await render())).toHaveLength(1);
  });
  it('is gone from the production stage build', async () => {
    vi.stubEnv('PUBLIC_OWD_STAGE', 'production');
    const html = await render();
    expect(robots(html)).toEqual([]);
    expect(html).not.toMatch(/noindex/i);
  });
  it('carries no note about it in the HTML (the explanation is in the template, not the page)', async () => {
    expect(await render()).not.toMatch(/publication clearance|lib\/robots/);
  });
});
