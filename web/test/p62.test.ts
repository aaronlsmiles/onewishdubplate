// The line art test page's honesty checks: the grid's sums are FINDINGS' numbers, every record line on the page is a line of FINDINGS, every number in the plain
// text is in FINDINGS, the plain text reads at a 12-year-old's level, and the words are the copy deck's.
import { readFileSync } from 'node:fs';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { beforeAll, describe, expect, test } from 'vitest';
import Page from '../src/pages/does-line-art-hide-less.astro';
import { BLUE, FOOT, GRID, HEAD, LEARNED, LOOKS, P62_CHAPTERS, P62_NOTES, P62_UI, TITLE, VIEWER, type LookId } from '../src/content/p62';
import {
  ARMS, WISHES, armSum, clipM1, countText, figure, formatAddress, m1Of, ninth, onFrame, p62, parseAddress, seedSum, shippedSum, titleOf,
} from '../src/lib/p62';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FINDINGS = src('../../p62/FINDINGS.md');
const DECK = src('../../docs/p62-page-copy.md');
const F = p62.findings;
const unbold = (s: string) => s.replace(/\*\*/g, '');
const row = (cells: string[]) => `|${cells.map((c) => (c ? ` ${c} ` : ' ')).join('|')}|`;

describe('the grid is FINDINGS', () => {
  test('the data is the study: ten wishes, five arms, two seeds, ten shipped', () => {
    expect(WISHES.map((w) => w.id)).toEqual(['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10']);
    expect(ARMS).toEqual(['L', 'Hd', 'Hp', 'C', 'N']);
    expect(Object.keys(p62.clips)).toHaveLength(100);
    expect(Object.keys(p62.shipped)).toHaveLength(10);
    for (const c of Object.values(p62.clips)) expect(Math.floor(c.run / 100)).toBe(c.seed === 1 ? 62 : 63);
  });

  test('§3: first seed minus second, summed, per arm (M1)', () => {
    const swing = Object.fromEntries(ARMS.map((a) => [a, seedSum(a, 1) - seedSum(a, 2)]));
    expect(swing).toEqual({ L: 1.5, Hd: 10, Hp: 1, C: -1, N: 4.5 });
    expect(seedSum('Hd', 1)).toBe(15.5);
    expect(seedSum('Hd', 2)).toBe(5.5);
    // and the table says the same
    const table = F.armSums;
    expect(table[0]).toEqual(['', 'L', 'Hd', 'Hp', 'C', 'N']);
  });

  test('§5: the arms\' M1 sums, the mean of the two seeds\' sums', () => {
    expect(Object.fromEntries(ARMS.map((a) => [a, armSum(a)]))).toEqual({ L: 5.75, Hd: 10.5, Hp: 5, C: 7.5, N: 6.25 });
    const m1Row = F.armSums.find((r) => r[0]!.startsWith('M1 sum'))!;
    expect(m1Row.slice(1).map(Number)).toEqual(ARMS.map((a) => armSum(a)));
  });

  test('§8: the shipped column sums to 12 over ten clips', () => {
    expect(shippedSum()).toBe(12);
    expect(FINDINGS).toContain('Shipped sums over the ten clips: M1 12 ');
  });

  test('a count is the mean of two counters\' unasked added or removed events', () => {
    expect(m1Of([{ type: 'added', what: '', cell: 'A1', asked: 'no' }, { type: 'altered', what: '', cell: 'A1', asked: 'no' }, { type: 'removed', what: '', cell: 'A1', asked: 'yes' }])).toBe(1);
    expect(clipM1('s01', 'L', 1)).toBe(0.25 * 2);
    expect(figure(0.5)).toBe('0.5');
    expect(figure(2)).toBe('2');
    expect(figure(5.75)).toBe('5.75');
  });

  test('every event sits in a ninth, or is the whole frame, and has a pin on a frame', () => {
    const all = [...Object.values(p62.clips), ...Object.values(p62.shipped)].flatMap((c) => [...c.events.opus, ...c.events.fable]);
    expect(all.length).toBeGreaterThan(100);
    for (const e of all) {
      expect(ninth(e.cell), e.cell).not.toBeNull();
      expect(onFrame(e, 'first') || onFrame(e, 'last')).toBe(true);
    }
  });
});

describe('every record line on the page is a line of FINDINGS', () => {
  const lines = new Set(FINDINGS.split('\n'));
  const has = (s: string) => expect(FINDINGS, s.slice(0, 60)).toContain(s);

  test('the finding line: the bold answer and the three sentences after it', () => {
    has(F.lead);
    has(F.tail);
    expect(F.tail.startsWith('So this run, at ten wishes and two seeds, could not tell the arms apart.')).toBe(true);
    expect(F.tail.endsWith('nothing here says the medium makes no difference.')).toBe(true);
  });
  test('the rule, the legend, the floors lines and the paragraphs', () => {
    has(`**The rule.** ${F.rule}`);
    for (const s of [F.cellLegend, F.m1Floors, F.m2Floors, F.counterDependent, F.a.after, F.separable.text, F.floor.text]) expect(lines.has(s), s.slice(0, 50)).toBe(true);
    has(F.blueStrokes);
    expect(DECK).toContain(F.blueStrokes.replace('The construction', 'Paragraph (verbatim from FINDINGS §5): The construction'));
  });
  test('the tables, row for row', () => {
    for (const t of [F.m1, F.m2, F.m4, F.armSums]) for (const r of t) expect(lines.has(row(r)), row(r)).toBe(true);
    expect(F.m1).toHaveLength(9);
    expect(F.m2).toHaveLength(9);
    expect(F.m4).toHaveLength(3);
  });
  test('the bullets and the headings', () => {
    for (const b of [...F.a.bullets, ...F.b.bullets]) expect(lines.has(b), b.slice(0, 50)).toBe(true);
    expect(F.a.bullets).toHaveLength(2);
    expect(F.b.bullets).toHaveLength(4);
    for (const h of [F.a.heading, F.b.heading, F.separable.heading, F.floor.heading]) expect(lines.has(`### ${h}`) || FINDINGS.includes(h), h).toBe(true);
  });
  test('the page prints each of them (the built page holds the text)', async () => {
    const html = await (await AstroContainer.create()).renderToString(Page);
    const text = html.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    for (const s of [F.lead, F.tail, F.rule, F.cellLegend, F.m1Floors, F.m2Floors, F.counterDependent, F.a.after, F.separable.text, F.floor.text, F.blueStrokes]) {
      expect(text, s.slice(0, 50)).toContain(unbold(s).replace(/\s+/g, ' '));
    }
    for (const r of [...F.m1.slice(1), ...F.m2.slice(1), ...F.m4.slice(1)]) for (const c of r) expect(text, c).toContain(unbold(c));
  });
});

describe('the plain text', () => {
  const STORY = [...P62_CHAPTERS.flatMap((c) => [c.title, ...c.band]), ...Object.values(P62_NOTES).flat()];
  const LEARNED_TEXT = LEARNED.items.flatMap((i) => [i.lead, i.body]);
  const PLAIN = [...STORY, ...LEARNED_TEXT];
  const tokens = (s: string) => [...s.matchAll(/(?<![\d.])\d+(?:\.\d+)?(?![\d])/g)].map((m) => m[0]);

  test('every number in it occurs in FINDINGS', () => {
    const nums = [...new Set(PLAIN.flatMap(tokens))];
    expect(nums.length).toBeGreaterThan(5);
    const missing = nums.filter((n) => !new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}(?![\\d]|\\.\\d)`).test(FINDINGS));
    expect(missing).toEqual([]);
  });

  test('and the figures it quotes are the data\'s', () => {
    const all = PLAIN.join('\n');
    expect(all).toContain(`from ${figure(seedSum('Hd', 1))} to ${figure(seedSum('Hd', 2))}`);
    expect(all).toContain(`differed by ${figure(seedSum('Hd', 1) - seedSum('Hd', 2))} unasked`);
    expect(all).toContain(`away in ${figure(11)} of 20`);
    expect(F.m4[2]).toEqual(['N, scrambled', '8.0', '11.0', '1.0', '0']);
    expect(all).toContain(`the same count for the same clip 60 times in 100`);
    expect(FINDINGS).toContain('| M1 (inspection) | 0.60 |');
    expect(all).toContain('Leaving the blue strokes aside, I found 5 unasked changes where the two counters found 14');
    expect(FINDINGS).toContain('Leaving the blue strokes aside, it is 5 against 14.');
    expect(FINDINGS).toContain('Over his 20 clips');
  });

  test('every spelled-out number is sourced', () => {
    const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20 };
    /** what each stands for, from the data: seeds and counters are two, the looks five, the wishes ten */
    const SOURCE: Record<string, number> = { two: 2, five: ARMS.length, ten: WISHES.length, twenty: 20 };
    const used = new Set<string>();
    const bad: string[] = [];
    for (const s of PLAIN) {
      for (const m of s.toLowerCase().matchAll(new RegExp(`\\b(${Object.keys(WORDS).join('|')})\\b`, 'g'))) {
        used.add(m[1]!);
        if (SOURCE[m[1]!] !== WORDS[m[1]!]) bad.push(`${m[1]}: ${s}`);
      }
    }
    expect(bad).toEqual([]);
    expect([...used].sort()).toEqual(['five', 'ten', 'twenty', 'two']);
  });

  // The replay's jargon list, less the words this page itself is about and labels with ("seed", "clip": the switch and the grid say them).
  const JARGON = /\b(median|metrics?|benchmark|optical flow|correlat\w*|variance|normali[sz]ed|dataset|algorithm|embedding|pre-?regist\w*|arbiter|ledger|contradict\w*|probes?|checkpoints?|gate|lanes?|px|pixels?|prompts?|tokens?|hash\w*|sha256|engine)\b|[ρα×]/i;
  const unquoted = (s: string) => s.replace(/"[^"]*"/g, '');
  test('field words appear only inside quotes', () => {
    const everything = [...PLAIN, ...Object.values(P62_UI)];
    expect(everything.filter((s) => JARGON.test(unquoted(s))).map((s) => `${unquoted(s).match(JARGON)![0]}: ${s}`)).toEqual([]);
    expect(everything.join('\n')).not.toMatch(/Draft|TODO|TBD/);
    expect(Object.values(P62_UI).join(' ')).not.toMatch(/\d/);
  });

  const syllables = (w: string) => {
    const s = w.toLowerCase().replace(/[^a-z]/g, '');
    if (!s) return 0;
    if (s.length <= 3) return 1;
    const t = s.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    return Math.max(1, (t.match(/[aeiouy]{1,2}/g) ?? []).length);
  };
  const reading = (paras: string[]) => {
    const sentences = paras.flatMap((p) => p.split(/(?<=[.!?])\s+/)).map((s) => s.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w)));
    const words = sentences.flat();
    const average = words.length / sentences.length;
    return { grade: 0.39 * average + 11.8 * (words.reduce((n, w) => n + syllables(w), 0) / words.length) - 15.59, average, longest: Math.max(...sentences.map((s) => s.length)) };
  };
  const layer = reading([...P62_CHAPTERS.flatMap((c) => c.band), ...Object.values(P62_NOTES).flat()]);
  const learned = reading(LEARNED.items.map((i) => `${i.lead} ${i.body}`));
  test(`the layer reads at grade 6 or below (${layer.grade.toFixed(2)}), 14 words a sentence on average (${layer.average.toFixed(1)}), none over 25 (${layer.longest})`, () => {
    expect(layer.grade).toBeLessThanOrEqual(6);
    expect(layer.average).toBeLessThanOrEqual(14);
    expect(layer.longest).toBeLessThanOrEqual(25);
  });
  test(`"What we learned" reads the same way (${learned.grade.toFixed(2)}, ${learned.average.toFixed(1)}, ${learned.longest})`, () => {
    expect(learned.grade).toBeLessThanOrEqual(6);
    expect(learned.average).toBeLessThanOrEqual(14);
    expect(learned.longest).toBeLessThanOrEqual(25);
  });
  test('the controls say the studio\'s shared words', () => {
    expect(P62_UI.follow).toBe('New to this? Read it in plain words');
    expect(P62_UI.hide).toBe('Hide plain words');
    expect(P62_UI.switch).toBe('Plain words');
  });
});

describe('the words are the copy deck\'s', () => {
  const deckChapters = [...DECK.matchAll(/^### In plain words · \d of \d: (.+)\n\n([\s\S]*?)(?=\n### |\n## )/gm)].map((m) => ({ title: m[1]!, paras: m[2]!.trim().split(/\n\n/) }));
  test('the layer\'s chapters, paragraph for paragraph', () => {
    expect(deckChapters.map((c) => c.title)).toEqual(P62_CHAPTERS.map((c) => c.title));
    // each chapter but the last ends with its "Next: ... →" control line, which the page builds from the titles
    const bands = deckChapters.map((c, i) => (i < deckChapters.length - 1 ? c.paras.slice(0, -1) : c.paras));
    expect(bands).toEqual(P62_CHAPTERS.map((c) => [...c.band]));
    expect(deckChapters.slice(0, -1).map((c) => c.paras.at(-1))).toEqual(P62_CHAPTERS.slice(1).map((c) => `Next: ${c.title} →`));
  });
  test('the pinned notes', () => {
    const notes = [...DECK.matchAll(/^- \*\*(.+?):\*\* (.+)$/gm)].map((m) => m[2]!);
    expect(notes).toEqual(Object.values(P62_NOTES).map((n) => n[0]));
  });
  test('"What we learned", item for item', () => {
    const items = [...DECK.matchAll(/^\d\. \*\*(.+?)\*\* (.+)$/gm)].map((m) => ({ lead: m[1]!, body: m[2]! }));
    expect(items).toEqual(LEARNED.items.map((i) => ({ lead: i.lead, body: i.body })));
  });
  test('the head, the grid and the viewer', () => {
    for (const s of [HEAD.title, HEAD.description, HEAD.navLabel, GRID.line, GRID.firstFrameRow, GRID.play, GRID.totalsSeed, GRID.totalsBoth, GRID.replay, VIEWER.first, VIEWER.last, VIEWER.opus, VIEWER.fable, VIEWER.none, VIEWER.hint, LEARNED.figure.caption, BLUE.detailCaption]) expect(DECK, s).toContain(s);
    for (const l of LOOKS) { expect(DECK).toContain(l.name); expect(DECK).toContain(l.first); }
    expect(GRID.clipFailed).toBe("The clip didn't load.");
    expect(GRID.retry).toBe('Try again');
  });
  test('the film and the write-up, after "What we learned"', () => {
    expect(DECK).toContain(`"${LEARNED.more.film}"`);
    expect(DECK).toContain(`"${LEARNED.more.thesis}"`);
    expect(LEARNED.more.filmHref).toBe('https://media.studionephele.com/onewishdubplate/p62/films/v2/film-16x9.mp4');
    expect(LEARNED.more.thesisHref).toBe('https://github.com/aaronlsmiles/onewishdubplate/blob/main/p62/THESIS.md');
  });
  test('the footer', () => {
    const credit = FOOT.frames.join('');
    expect(DECK).toContain(credit.replace('Start frames: ', 'Start frames: '));
    expect(DECK).toContain(FOOT.tools);
    expect(FOOT.registrationHref).toContain('/p62-registered/');
    expect(DECK).toContain(`${FOOT.record} (${FOOT.recordHref})`);
    expect(FOOT.recordHref).toBe('https://doi.org/10.5281/zenodo.25781069');
  });
});

describe('the page', () => {
  let html = '';
  beforeAll(async () => { html = await (await AstroContainer.create()).renderToString(Page); });
  const text = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

  test('the head: the title and the description', () => {
    expect(html).toContain(`<title>${HEAD.title}</title>`);
    expect(html).toContain(`<meta name="description" content="${HEAD.description}">`);
  });
  test('every cell is a link to its clip file and says its count', () => {
    const cells = [...html.matchAll(/<a class="lat-l s(\d)"[^>]*href="([^"]+)"[^>]*data-clip="([^"]+)"[^>]*>[\s\S]*?<span class="lat-n[^"]*">([^<]+)<\/span>/g)];
    expect(cells).toHaveLength(ARMS.length * WISHES.length * 2 + WISHES.length);
    const g = cells.find((m) => m[3] === 's03-Hd-2')!;
    expect(g[2]).toBe(`https://media.studionephele.com/onewishdubplate/p62/clips/Hd/s03-seed${p62.clips['s03-Hd-2']!.run}.mp4`);
    expect(g[4]).toBe(`${figure(clipM1('s03', 'Hd', 2))} ${GRID.unasked}`);
  });
  test('the totals rows: this seed for both seeds, then both seeds, and the shipped 12', () => {
    const foot = /<tfoot>[\s\S]*<\/tfoot>/.exec(html)![0];
    for (const a of ARMS) {
      expect(foot).toContain(`>${figure(seedSum(a, 1))}<`);
      expect(foot).toContain(`>${figure(armSum(a))}</td>`);
    }
    expect(text(foot)).toContain('12');
    expect(text(foot)).toContain(GRID.shippedTotal);
  });
  test('the shipped cells link to the replay by node', () => {
    const links = [...html.matchAll(/class="lat-replay" href="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toEqual(WISHES.map((_, i) => `/?w=n${String(i + 1).padStart(3, '0')}`));
  });
  test('the footer: the credits and the links', () => {
    const foot = /<footer[\s\S]*?<\/footer>/.exec(html)![0];
    expect(html.match(/<footer\b/g)).toHaveLength(1);
    expect(text(foot)).toContain(FOOT.frames.join(''));
    expect(text(foot)).toContain(FOOT.tools);
    const links = [...foot.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], text(m[2]!)]);
    expect(links).toEqual([[FOOT.licence, 'CC BY 4.0'], [FOOT.findingsHref, 'The findings'], [FOOT.registrationHref, 'The registration'], [FOOT.recordHref, 'The record: doi:10.5281/zenodo.25781069'], [FOOT.codeHref, 'Code: MIT'], ['/does-line-art-hide-less', FOOT.lineArt]]);
    expect(foot).toContain('aria-current="page"');
  });
  test('"What we learned" ends with the film and the write-up, after the items', () => {
    const learned = /<section class="lat-learned"[\s\S]*?<\/section>/.exec(html)![0];
    const links = [...learned.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], text(m[2]!)]);
    expect(links).toEqual([[LEARNED.more.filmHref, LEARNED.more.film], [LEARNED.more.thesisHref, LEARNED.more.thesis]]);
    expect(learned.indexOf(LEARNED.more.filmHref)).toBeGreaterThan(learned.lastIndexOf('</ol>'));
  });
  test('the title row links to "What we learned" and the seed bar opens the grid', () => {
    expect(html).toContain(`<a class="lat-jump" href="#learned">${TITLE.learned}</a>`);
    expect(html).toContain('<section class="lat-learned" id="learned"');
    expect(html.indexOf('class="lat-bar"')).toBeGreaterThan(html.indexOf('class="lat-grid"'));
    expect(html.indexOf('class="lat-bar"')).toBeLessThan(html.indexOf('id="grid-h"'));
    expect(html.indexOf('class="lat-seed-wrap"')).toBe(-1);
  });
  test('the totals strip names each look and its total for each seed, as the totals row does', () => {
    // FINDINGS §3: the first and second seed's M1 sums, in look order
    const lines = JSON.parse(/data-lines="([^"]+)"/.exec(html)![1]!.replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
    expect(lines).toEqual([
      'Line art 6.5 · Painted 15.5 · Photographic 5.5 · Guides 7 · Scrambled 8.5',
      'Line art 5 · Painted 5.5 · Photographic 4.5 · Guides 8 · Scrambled 4',
    ]);
    expect(html).toContain('aria-live="polite" data-strip');
    for (const s of [1, 2]) expect(html).toContain(`<span class="s${s}">${GRID.totalsSeed} ${s}</span>`);
  });
  test('the one-wish view: a sticky row with the wish and the seed, six looks that carry a still and a count, no picker', () => {
    const row = /<div class="lat-prow">[\s\S]*?<div class="lat-looks"/.exec(html)![0];
    expect(row).toContain('data-step="-1"');
    expect(row).toContain('data-step="1"');
    expect(row).toContain('data-seed-switch data-pending');
    expect(html).not.toContain('<select');
    expect(html).not.toContain('lat-thumb');
    const looks = /<div class="lat-looks"[\s\S]*?<div class="lat-pstage"/.exec(html)![0];
    expect(looks.match(/<button\b/g)).toHaveLength(6);
    expect(looks.match(/<img\b/g)).toHaveLength(6);
    expect(looks.match(/class="lat-lcount"/g)).toHaveLength(6);
    expect(looks).toContain(`>${countText(clipM1('s01', 'L', 1), GRID.unasked)}<`);
  });
  test('What the test said, in order: the legend, the floors line, the M1 table, the M2 details, the rule, the subsections', () => {
    const at = (s: string) => { const i = html.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i; };
    const order = [at('class="lat-legend"'), at('id="m1-floors"'), at('<table class="verdict">'), at('<details class="lat-m2">'), at('class="lat-rule"'), at(`<h3>${F.a.heading}</h3>`)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  test('both verdict tables label every value cell, for the restacked view', () => {
    const tables = [...html.matchAll(/<table class="verdict">([\s\S]*?)<\/table>/g)].map((m) => m[1]!);
    expect(tables).toHaveLength(3);
    for (const t of tables.slice(0, 2)) {
      const cells = t.match(/<td\b[^>]*>/g)!;
      expect(cells.length).toBe(8 * 4);
      expect(cells.every((c) => c.includes('data-label='))).toBe(true);
    }
  });
  test('the blue strokes figure: labelled stills, an enlarged detail of each last frame, and the two bars from the table', () => {
    const blue = /<section class="lat-blue"[\s\S]*?<\/section>/.exec(html)![0];
    expect(blue.match(new RegExp(`>${VIEWER.first}<`, 'g'))).toHaveLength(2);
    expect(blue.match(new RegExp(`>${VIEWER.last}<`, 'g'))).toHaveLength(2);
    expect(blue.match(new RegExp(`<figcaption>${BLUE.detailCaption}</figcaption>`, 'g'))).toHaveLength(2);
    // Each name caption closes the figure that holds its pair, ahead of that figure's detail.
    expect(blue).toMatch(/<\/div><figcaption>Guides, seed 1: kept<\/figcaption><\/figure><figure class="lat-bdet">/);
    expect(blue).toMatch(/<\/div><figcaption>Scrambled, seed 1: erased<\/figcaption><\/figure><figure class="lat-bdet">/);
    expect(blue.match(/class="lat-bdetail" src="\/p62\/detail\/[CN]-s05-s1-last\.webp"/g)).toHaveLength(2);
    expect(blue.match(/class="lat-bbox"/g)).toHaveLength(2);
    expect(blue).toContain(BLUE.strip);
    const bars = [...blue.matchAll(/<span class="sw-l">([^<]+)<\/span><span class="sw-row"><span class="sw-bar" style="--w:([\d.]+)%"><\/span><b class="sw-v">([^<]+)<\/b>/g)].map((m) => [m[1], Number(m[2]), m[3]]);
    expect(bars).toEqual([[BLUE.guides, 92.5, F.m4[1]![1]], [BLUE.scrambled, 40, F.m4[2]![1]]]);
    expect(F.m4[1]![1]).toBe('18.5');
    expect(F.m4[2]![1]).toBe('8.0');
  });
  test('"What we learned": items 1 and 2, the figure, then items 3 to 7', () => {
    const learned = /<section class="lat-learned"[\s\S]*?<\/section>/.exec(html)![0];
    const a = learned.indexOf('lat-items-a'), fig = learned.indexOf('<figure class="lat-swing"'), b = learned.indexOf('lat-items-b');
    expect([a, fig, b].every((n) => n > 0) && a < fig && fig < b).toBe(true);
    expect(learned).toContain('<ol class="lat-items lat-items-b" start="3">');
    expect(learned.match(/<li><strong>/g)).toHaveLength(7);
  });
  test('no heading is empty, and the viewer\'s title is not a heading', () => {
    expect([...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].filter((m) => !m[2]!.replace(/<[^>]+>/g, '').trim())).toEqual([]);
    expect(html).toContain('<p id="lat-vt" class="lat-vtitle" data-vtitle>');
  });
  test('nothing on the page is set below 12 px, and prose and headings use the pretty wrap', () => {
    const css = src('../src/styles/p62.css');
    expect([...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((n) => n < 12)).toEqual([]);
    expect(css).toMatch(/\.lat-page :is\(p, li\) \{ max-width: 68ch; \}/);
    expect(css).toMatch(/text-wrap: pretty/);
  });

  test('the viewer\'s title and the address', () => {
    expect(titleOf({ wish: 's04', look: 'C', seed: 2 })).toBe('Let the near train run, and never stop. · Guides · seed 2');
    expect(titleOf({ wish: 's04', look: 'P02', seed: 2 })).toBe('Let the near train run, and never stop. · P02 as shipped');
    expect(parseAddress('#s03-Hd-2')).toEqual({ wish: 's03', look: 'Hd', seed: 2 });
    expect(parseAddress('#s11-Hd-2')).toBeNull();
    expect(parseAddress('#s03-X-2')).toBeNull();
    expect(formatAddress({ wish: 's10', look: 'P02' as LookId, seed: 1 })).toBe('s10-P02-1');
  });
});
