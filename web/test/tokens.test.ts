import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

describe('tokens.css', () => {
  it('defines --gold for light, system-dark and forced-dark', () => {
    expect(css).toMatch(/:root \{[^}]*--gold: #c4922a;/s);
    expect(css).toMatch(/prefers-color-scheme: dark\)[^]*?:root:not\(\[data-theme="light"\]\) \{[^}]*--gold: #d6a43c;/);
    expect(css).toMatch(/:root\[data-theme="dark"\] \{[^}]*--gold: #d6a43c;/s);
  });
});
