import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

describe('tokens.css', () => {
  it('defines --gold for light, system-dark and forced-dark', () => {
    expect(css).toMatch(/:root \{[^}]*--gold: #c4922a;/s);
    expect(css).toMatch(/prefers-color-scheme: dark\)[^]*?:root:not\(\[data-theme="light"\]\) \{[^}]*--gold: #d6a43c;/);
    expect(css).toMatch(/:root\[data-theme="dark"\] \{[^}]*--gold: #d6a43c;/s);
  });

  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05); };
  const block = (re: RegExp) => css.match(re)![0];
  const light = block(/:root \{[^}]*\}/s);
  const dark = block(/:root\[data-theme="dark"\] \{[^}]*\}/s);
  const systemDark = block(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{[^}]*\}/s);
  const tok = (b: string, name: string) => b.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))![1]!;
  const themes = { light, 'forced dark': dark, 'system dark': systemDark };

  it('keeps the system-dark and forced-dark blocks the same palette', () => {
    for (const name of ['ground', 'surface', 'raised', 'border', 'rule', 'control', 'text', 'muted', 'faint', 'gold', 'pencil', 'pencil-ink', 'pencil-wash']) expect(tok(systemDark, name), name).toBe(tok(dark, name));
  });

  it('keeps --control at 3:1 on the ground and on the surface, in all three palettes', () => {
    for (const [name, b] of Object.entries(themes)) for (const on of ['ground', 'surface']) expect(ratio(tok(b, 'control'), tok(b, on)), `${name} on ${on}`).toBeGreaterThanOrEqual(3);
    expect(tok(light, 'control')).toBe('#7f7a71');
  });

  it('keeps the plain-words text AA: ink, muted and the pencil ink on the wash, and the pencil ink on the ground', () => {
    for (const [name, b] of Object.entries(themes)) {
      for (const t of ['pencil-ink', 'text', 'muted']) expect(ratio(tok(b, t), tok(b, 'pencil-wash')), `${name} ${t} on the wash`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(tok(b, 'pencil-ink'), tok(b, 'ground')), `${name} pencil-ink on the ground`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(tok(b, 'pencil-ink'), tok(b, 'surface')), `${name} pencil-ink on the surface`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
