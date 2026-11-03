// break-ui: the tab, the bill and provenance on the worst-case world (test/worst/world.ts). The page itself is checked on the
// worst-case build in e2e-worst/ (`npm run e2e:worst`).
import { describe, expect, it } from 'vitest';
import { World } from '@owd/engine/schema';
import { billView, provenanceRows } from '../src/lib/bill';
import { G, ROW_MIN_SCALE, layoutTab, tabSvg, textBox } from '../src/lib/timeline';
import { worstIds, worstWorld } from './worst/world';
import { world as real } from '../src/lib/world';
import raw from '../src/data/world.json?raw';

const w = worstWorld();
const ids = worstIds();
const node = (id: string) => w.nodes.find((n) => n.id === id)!;
const overlap = (a: ReturnType<typeof textBox>, b: ReturnType<typeof textBox>) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

describe('the worst-case world', () => {
  it('is a valid world with two forks more than the real one and ten standing prices on the trunk', () => {
    expect(World.safeParse(w).success).toBe(true);
    const forks = (x: typeof w) => x.branches.filter((b) => b.from_node !== null).length;
    expect(forks(w)).toBe(forks(real) + 2);
    expect(billView(w, node(ids.last)).standing).toHaveLength(10);
  });

  it('numbers its own wishes and forks after the real world\'s, so a promotion into the real world never collides with one', () => {
    // It once took n011 and b4 by hand; the first promotion made both real, and the tab walked b4 -> n011 -> b4 for ever.
    const own = new Set([...real.nodes.map((n) => n.id), ...real.branches.map((b) => b.id)]);
    expect(Object.values(ids).filter((id) => own.has(id))).toEqual([]);
    expect(new Set(w.nodes.map((n) => n.id)).size).toBe(w.nodes.length);
    expect(new Set(w.branches.map((b) => b.id)).size).toBe(w.branches.length);
    for (const orientation of ['row', 'column'] as const) expect(layoutTab(w, { orientation }).nodes).toHaveLength(w.nodes.length);
  });

  it('refuses a clip with no seed before it can reach the page', () => {
    const broken = JSON.parse(raw);
    delete broken.nodes[0].lanes.wished.final.seed;
    expect(World.safeParse(broken).success).toBe(false);
  });

  it('gives provenance an empty task id to say "Not recorded" about', () => {
    expect(provenanceRows(node(ids.last)).find((r) => r.lane === 'wished')!.taskId).toBe('');
  });
});

describe('the tab on the worst-case world', () => {
  const row = layoutTab(w, { orientation: 'row' });

  it('keeps lane notes and stopped labels apart and off the wishes, with five forks', () => {
    const boxes = row.texts.map((t) => ({ t, b: textBox(t) }));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(overlap(a.b, b.b), `${a.t.text} / ${b.t.text}`).toBe(false);
      for (const n of row.nodes) expect(overlap(a.b, { x1: n.x - 6, x2: n.x + G.thumbW + 6, y1: n.y - 6, y2: n.y + G.thumbH + 6 }), `${a.t.text} / ${n.id}`).toBe(false);
    }
  });

  it('draws a long trunk at its own size, wider than the box, with a floor on how far it may be scaled', () => {
    expect(row.width).toBeGreaterThan(G.rowWidth);
    expect(tabSvg(w, row, { selected: ids.last })).toContain(`style="min-width:${Math.round(row.width * ROW_MIN_SCALE)}px"`);
  });

  it.each([['row', row], ['column 730', layoutTab(w, { orientation: 'column', width: 730 })]] as const)(
    'keeps a seven-digit credit count inside its totals block (%s)',
    (_n, l) => {
      const svg = tabSvg(w, l, { selected: ids.last });
      // Every figure is right-aligned at the same x, and the longest one still starts right of the block's left edge.
      const figs = [...svg.matchAll(/<text class="fig" x="([\d.]+)" y="[\d.]+" text-anchor="end">([^<]+)<\/text>/g)].map((m) => ({ x: Number(m[1]), text: m[2]! }));
      expect(figs.some((f) => f.text === '1,183,288')).toBe(true);
      const left = Math.min(...l.lanes.map((x) => x.totalsAt.x));
      for (const f of figs) expect(f.x - f.text.length * G.charW, f.text).toBeGreaterThanOrEqual(left - 0.5);
    },
  );
});
