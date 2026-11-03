// The plain-words layer's rules (the hub's docs/plain-words.md): every digit from the data, spelled-out figures sourced, field terms
// only inside quotes, a reading level a 12-year-old manages, every note placed once, and the pure helpers behind ?plain=.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ledger } from '@owd/engine/ledger';
import { CHAPTERS, NOTES, UI } from '../src/content/plainwords';
import { carryHref, resolvePlain, withoutPlain } from '../src/lib/plain';
import { trunkOf } from '../src/lib/facts';
import { world } from '../src/lib/world';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const STORY = [...CHAPTERS.flatMap((c) => [c.title, ...c.band]), ...Object.values(NOTES).flat()];
const EVERYTHING = [...STORY, ...Object.values(UI)];
const LABELS = CHAPTERS.map((_, i) => `${UI.label} · ${i + 1} of ${CHAPTERS.length}`);
const unquoted = (s: string) => s.replace(/"[^"]*"/g, '');

const trunk = ledger(world, trunkOf(world).id);
/** Gate F's "no": one wish of ten (STATUS.md, Gate F 9 of 10: the data holds no gate marks, so this is the one figure typed in). */
const GATE_F_NO = 1;
const laws = src('../../laws.md').split('\n').filter((l) => /^\d+\. /.test(l)).length;
const ALLOWED = new Set<string>([
  world.nodes.length, trunk.wishes, trunk.standing, trunk.charge_wishes, GATE_F_NO, CHAPTERS.length,
  ...CHAPTERS.map((_, i) => i + 1),
].map(String));

describe('honest numbers', () => {
  test('the data says what the words say', () => {
    expect([world.nodes.length, trunk.wishes, trunk.standing, trunk.charge_wishes]).toEqual([10, 7, 6, 17]);
    expect(laws).toBe(4);
  });
  test('every digit has a source in the data', () => {
    const digits = [...STORY, ...LABELS].flatMap((s) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]));
    expect(digits.length).toBeGreaterThan(0);
    expect(digits.filter((d) => !ALLOWED.has(d)), 'digits with no source').toEqual([]);
    expect(Object.values(UI).join(' ')).not.toMatch(/\d/);
  });
  test('the figures the words print are the ones the data holds', () => {
    const all = STORY.join('\n');
    expect(all).toContain(`I made ${world.nodes.length} wishes`);
    expect(all).toContain(`paid ${trunk.charge_wishes} times`);
    expect(all).toContain(`In ${GATE_F_NO} wish out of ${world.nodes.length}`);
  });
  const WORDS: Record<string, number> = { three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, hundred: 100 };
  /** spelled-out figures: what each stands for */
  const SPELLED: Record<string, number> = { two: 2, four: laws, six: trunk.standing };
  test('every spelled-out figure is sourced', () => {
    const bad: string[] = [];
    for (const s of STORY) {
      for (const m of s.toLowerCase().matchAll(new RegExp(`\\b(two|${Object.keys(WORDS).join('|')})\\b`, 'g'))) {
        const w = m[1]!;
        const value = w === 'two' ? 2 : WORDS[w]!;
        if (SPELLED[w] !== value) bad.push(`"${w}" has no source: ${s}`);
      }
    }
    expect(bad).toEqual([]);
    // "two short films": the two lanes of a wish
    expect(Object.keys(world.nodes[0]!.lanes)).toHaveLength(2);
  });
});

describe('plain words', () => {
  // Field words may appear only in quotes, naming a label on the page ("the page calls these ...").
  const JARGON = /\b(median|metrics?|benchmark|optical flow|correlat\w*|variance|normali[sz]ed|dataset|algorithm|embedding|pre-?regist\w*|arbiter|ledger|contradict\w*|accrete\w*|probes?|seeds?|checkpoints?|gate|lanes?|px|pixels?|prompts?|tokens?|hash\w*|sha256|branch\w*|trunk|clips?|engine|reading b)\b|\bmodel checkpoint\b|[ρα×]/i;
  test('field words appear only inside quotes', () => {
    // "AI model" and "video model" are the plain words for the thing; "model checkpoint" is the field term.
    expect(EVERYTHING.filter((s) => JARGON.test(unquoted(s))).map((s) => `${unquoted(s).match(JARGON)![0]}: ${s}`)).toEqual([]);
  });

  /** Flesch-Kincaid grade over the story's sentences (titles aside), with the usual syllable heuristic. */
  const syllables = (w: string) => {
    const s = w.toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return 0;
    if (s.length <= 3) return 1;
    const t = s.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    return Math.max(1, (t.match(/[aeiouy]{1,2}/g) ?? []).length);
  };
  const sentences = [...CHAPTERS.flatMap((c) => c.band), ...Object.values(NOTES).flat()]
    .flatMap((p) => p.split(/(?<=[.!?])\s+/)).map((s) => s.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)));
  const words = sentences.flat();
  const grade = 0.39 * (words.length / sentences.length) + 11.8 * (words.reduce((n, w) => n + syllables(w), 0) / words.length) - 15.59;
  const average = words.length / sentences.length;
  const longest = Math.max(...sentences.map((s) => s.length));

  test(`reads at grade 6 or below (Flesch-Kincaid ${grade.toFixed(2)})`, () => {
    expect(grade).toBeLessThanOrEqual(6);
  });
  test(`short sentences: 14 words on average (${average.toFixed(1)}), none over 25 (longest ${longest})`, () => {
    expect(average).toBeLessThanOrEqual(14);
    expect(sentences.filter((s) => s.length > 25).map((s) => s.join(' '))).toEqual([]);
  });
  test('no draft notes, and the controls say the studio\'s shared words', () => {
    expect(EVERYTHING.join('\n')).not.toMatch(/Draft|TODO|TBD/);
    expect(UI.follow).toBe('New to this? Read it in plain words');
    expect(UI.hide).toBe('Hide plain words');
    expect(UI.switch).toBe('Plain words');
  });
});

test('the words are the copy file, exactly as written', () => {
  const copy = src('../../docs/plain-words-copy.md');
  const missing = STORY.filter((s) => !copy.includes(s.replace(/^In plain words · \d of \d: /, '')));
  expect(missing).toEqual([]);
});

describe('?plain= and the links', () => {
  test('a link wins, then the stored choice, then off', () => {
    expect(resolvePlain('?plain=1', null)).toEqual({ on: true, remember: true });
    expect(resolvePlain('?plain=0', 'on')).toEqual({ on: false, remember: true });
    expect(resolvePlain('?w=n003', 'on')).toEqual({ on: true, remember: false });
    expect(resolvePlain('', null)).toEqual({ on: false, remember: false });
  });
  test('a reader\'s own click drops ?plain= and keeps the rest', () => {
    expect(withoutPlain('http://x.test/?plain=1&w=n004')).toBe('http://x.test/?w=n004');
    expect(withoutPlain('http://x.test/?w=n004')).toBeNull();
  });
  test('the choice travels into other studio pages only', () => {
    expect(carryHref('https://stilldrawn.studionephele.com/explore', true)).toBe('https://stilldrawn.studionephele.com/explore?plain=1');
    expect(carryHref('https://stilldrawn.studionephele.com/explore?plain=1', false)).toBe('https://stilldrawn.studionephele.com/explore');
    expect(carryHref('https://media.studionephele.com/a.mp4', true)).toBe('https://media.studionephele.com/a.mp4');
    expect(carryHref('https://example.org/', true)).toBe('https://example.org/');
  });
});
