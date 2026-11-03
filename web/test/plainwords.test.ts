// The plain-words layer's rules (the hub's docs/plain-words.md): every digit from the data, spelled-out figures sourced, field terms
// only inside quotes, a reading level a 12-year-old manages, every note placed once, and the pure helpers behind ?plain=.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ledger } from '@owd/engine/ledger';
import { CHAPTERS, NOTES, UI } from '../src/content/plainwords';
import { carryHref, resolvePlain, withoutPlain } from '../src/lib/plain';
import { history } from '@owd/engine/graph';
import { ledgerAt } from '@owd/engine/apply';
import { trunkOf } from '../src/lib/facts';
import { LANE_CAPTION } from '../src/lib/bill';
import { world } from '../src/lib/world';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const STORY = [...CHAPTERS.flatMap((c) => [c.title, ...c.band]), ...Object.values(NOTES).flat()];
const EVERYTHING = [...STORY, ...Object.values(UI)];
const LABELS = CHAPTERS.map((_, i) => `${UI.label} · ${i + 1} of ${CHAPTERS.length}`);
const unquoted = (s: string) => s.replace(/"[^"]*"/g, '');

const trunk = ledger(world, trunkOf(world).id);
/** "I made N wishes": the author's own (the seeds). A visitor's wish promoted into the world (n011 on "Room") is not one of them. */
const mine = world.nodes.filter((n) => n.source !== 'visitor').length;
/** Gate F's "no": one wish of ten, the author's ten (STATUS.md, Gate F 9 of 10: the data holds no gate marks, so this is the one figure typed in). */
const GATE_F_NO = 1;
const laws = src('../../laws.md').split('\n').filter((l) => /^\d+\. /.test(l)).length;
const ALLOWED = new Set<string>([
  mine, trunk.wishes, trunk.standing, trunk.charge_wishes, GATE_F_NO, CHAPTERS.length,
  ...CHAPTERS.map((_, i) => i + 1),
].map(String));

describe('honest numbers', () => {
  test('the data says what the words say', () => {
    expect([mine, trunk.wishes, trunk.standing, trunk.charge_wishes]).toEqual([10, 7, 6, 17]);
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
    expect(all).toContain(`I made ${mine} wishes`);
    expect(all).toContain(`paid ${trunk.charge_wishes} times`);
    expect(all).toContain(`In ${GATE_F_NO} wish out of ${mine}`);
  });
  const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, hundred: 100 };
  /** spelled-out figures: what each stands for, computed from the data (two: a wish's lanes; four: the laws; six: the trunk's standing prices) */
  const SPELLED: Record<string, number> = { two: Object.keys(world.nodes[0]!.lanes).length, four: laws, six: trunk.standing };
  test('every spelled-out figure is sourced, and the source really is that number', () => {
    const bad: string[] = [];
    const used = new Set<string>();
    for (const s of STORY) {
      for (const m of s.toLowerCase().matchAll(new RegExp(`\\b(${Object.keys(WORDS).join('|')})\\b`, 'g'))) {
        const w = m[1]!;
        used.add(w);
        if (SPELLED[w] !== WORDS[w]) bad.push(`"${w}" is ${WORDS[w]} but its source says ${SPELLED[w]}: ${s}`);
      }
    }
    expect(bad).toEqual([]);
    expect([...used].sort()).toEqual(['four', 'six', 'two']);
  });
});

describe('plain words', () => {
  // Field words may appear only in quotes, naming a label on the page ("the page calls these ...").
  const JARGON = /\b(median|metrics?|benchmark|optical flow|correlat\w*|variance|normali[sz]ed|dataset|algorithm|embedding|pre-?regist\w*|arbiter|ledger|contradict\w*|accrete\w*|probes?|seeds?|checkpoints?|gate|lanes?|px|pixels?|prompts?|tokens?|hash\w*|sha256|clips?|engine|reading b)\b|\bmodel checkpoint\b|[ρα×]/i;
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

/** The copy file's own structure: chapters under "### In plain words · N of 3: Title", notes under "**At ...**" lines. */
function parseCopy() {
  const lines = src('../../docs/plain-words-copy.md').split('\n');
  const chapters: { title: string; paras: string[]; last: string }[] = [];
  const notes: string[] = [];
  let mode: 'chapter' | 'note' | null = null;
  for (let k = 0; k < lines.length; k += 1) {
    const l = lines[k]!;
    const h = /^### In plain words · \d of \d: (.+)$/.exec(l);
    if (h) { chapters.push({ title: h[1]!, paras: [], last: '' }); mode = 'chapter'; continue; }
    if (l.startsWith('## ')) { mode = null; continue; }
    if (/^\*\*At .*\*\*/.test(l)) { mode = 'note'; continue; }
    if (!l.trim()) continue;
    if (mode === 'chapter') chapters[chapters.length - 1]!.paras.push(l);
    else if (mode === 'note') notes.push(l);
  }
  // each chapter ends with its control line ("Next: ... →" or "Hide plain words"), which the page builds from UI and the titles
  for (const c of chapters) c.last = c.paras.pop()!;
  return { chapters, notes };
}

test('the words are the copy file, paragraph for paragraph, in order', () => {
  const copy = parseCopy();
  expect(copy.chapters.map((c) => c.title)).toEqual(CHAPTERS.map((c) => c.title));
  expect(copy.chapters.map((c) => c.paras)).toEqual(CHAPTERS.map((c) => [...c.band]));
  expect(copy.chapters.map((c) => c.last)).toEqual([...CHAPTERS.slice(1).map((c) => `Next: ${c.title} →`), UI.hide]);
  expect(copy.notes).toEqual(Object.values(NOTES).map((n) => n[0]));
  expect(Object.keys(NOTES)).toEqual(['bill', 'scrub', 'fork', 'wish']);
});

test('the quoted labels are the page\'s visible captions', () => {
  const quoted = new Set(STORY.flatMap((s) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)));
  const page = new Set<string>([...Object.values(LANE_CAPTION), 'standing', 'Wishes', 'Standing', 'Charge-wishes', 'Credits']);
  expect([...quoted].filter((q) => !page.has(q))).toEqual([]);
  // the bill's four labels are the ones the Bill component prints
  const bill = src('../src/components/Bill.astro');
  for (const l of ['Wishes', 'Standing', 'Charge-wishes', 'Credits']) expect(bill).toContain(`'${l}'`);
});

test('ordinals point at the right wish', () => {
  const ord = [...STORY.join('\n').matchAll(/\bthe (first|second|third|last) wish\b/g)].map((m) => m[1]!);
  expect(ord.sort()).toEqual(['last', 'second']);
  const trunkNodes = history(world, trunkOf(world).id);
  // "the river from the second wish": the trunk's second wish is n002, and it is the river
  expect(trunkNodes[1]!.id).toBe('n002');
  expect(trunkNodes[1]!.wish.text.toLowerCase()).toContain('river');
  // "the last wish on the main line": the trunk's last wish is the one whose bill has six prices standing
  const last = trunkNodes[trunkNodes.length - 1]!;
  expect(last.id).toBe('n010');
  expect(ledgerAt(world, last.id).standing).toBe(6);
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
