import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, it } from 'vitest';
import Index from '../src/pages/index.astro';

// The replay page's credits and licences (publication clearance, 4 Nov 2026): the start frame is a CC BY 4.0 panel and must be credited with
// the licence linked and the change named; the clips are Runway Gen-4.5 outputs and are given no licence; the readings are Claude's.
let html = '';
let foot = '';
beforeAll(async () => {
  html = await (await AstroContainer.create()).renderToString(Index);
  foot = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] ?? '';
});
const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const paras = (h: string) => [...h.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
const links = (h: string) => [...h.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], text(m[2])]);

describe('the replay page footer', () => {
  it('is one footer, after the main content and before the page\'s scripts', () => {
    expect(html.match(/<footer\b/g)).toHaveLength(1);
    expect(html.indexOf('</main>')).toBeLessThan(html.indexOf('<footer'));
    expect(html.indexOf('</footer>')).toBeLessThan(html.indexOf('</body>'));
  });
  it('credits the start frame: panel, author, CC BY 4.0 linked, cropped and animated', () => {
    expect(paras(foot)).toContain('Start frame: StillDrawn est-line-2 (Aaron Smiles), CC BY 4.0, cropped and animated.');
    expect(links(foot)).toContainEqual(['https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0']);
  });
  it('credits the clips to Runway Gen-4.5 and the readings to Claude', () => {
    expect(paras(foot)).toContain('Clips made with Runway Gen-4.5; readings by Claude.');
  });
  it('gives the clips no licence: the only licences named are the frame\'s CC BY and the code\'s MIT, and neither is on the clips\' line', () => {
    const clipLine = paras(foot).find((l) => l.startsWith('Clips made with'))!;
    expect(clipLine).not.toMatch(/CC|MIT|licen|free to|reuse/i);
    expect(paras(foot).join('\n').match(/\b(CC BY [\d.]+|MIT)\b/g)).toEqual(['CC BY 4.0', 'MIT']);
  });
  it('links the code (MIT) and the film', () => {
    expect(links(foot)).toContainEqual(['https://github.com/aaronlsmiles/onewishdubplate', 'Code: MIT']);
    expect(links(foot)).toContainEqual(['https://media.studionephele.com/onewishdubplate/films/v1/film-16x9.mp4', 'Watch the film']);
  });
  it('has exactly those links: the licence, the code, the film and the line art test (the top bar\'s link is hidden on a phone)', () => {
    expect(links(foot)).toHaveLength(4);
    expect(links(foot)).toContainEqual(['/does-line-art-hide-less', 'Line art test']);
    expect(foot).not.toContain('aria-current');
  });
});
