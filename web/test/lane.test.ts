// The visitors' lane on the tab (the room page): extends layoutTab with the visitor wishes, and leaves the replay's tab byte for byte what it was.
import { describe, expect, it } from 'vitest';
import type { ArbiterOut, World } from '@owd/engine/schema';
import { keyAction, moveFocus } from '../src/lib/keys';
import { fixedScale, G, layoutTab, ROW_MIN_SCALE, tabSvg, textBox, VISITOR_LANE, visitorLaneWorld, type Tile } from '../src/lib/timeline';
import { vlabel, vtidy } from '../src/lib/label';
import { roomWorld, type VisitorWish } from '../src/lib/room/world';
import { beforePromotions } from '../src/lib/room/testing/pre-promotion';
import { world as real } from '../src/lib/world';

const arbiter = (verdict: 'accrete' | 'fork', contradicts: string | null = null): ArbiterOut => ({
  reading: 'r', fields: { paid_by: 'nearest', term: 'forever' }, verdict, contradicts,
  grant: { text: 'g', prompt: 'p No text on screen.', at_seconds: 0 }, price: { text: 'price', taken_from: 'w', prompt: 'p No text on screen.', at_seconds: 1 },
  debt: { kind: 'standing' }, reasoning: 'x',
});
const visitor = (seq: number, fork = false): VisitorWish => ({
  id: `v${String(seq).padStart(3, '0')}`, seq, wish: { text: `visitor wish ${seq}`, paid_by: null, term: null },
  arbiter: fork ? arbiter('fork', 'n004') : arbiter('accrete'), witnessedAt: '2026-11-03T12:00:00.000Z',
  lanes: { wished: { credits: 24, clipKey: `k/${seq}-w.mp4`, succeeded: true }, billed: { credits: 36, clipKey: `k/${seq}-b.mp4`, succeeded: true } },
});
/** The room's world with n visitor wishes (the one at `forkAt`, if given, forks), and the ids that sit in it. */
function room(n: number, forkAt = 0, canonical: World = real): { world: World; ids: string[] } {
  const rw = roomWorld(canonical, Array.from({ length: n }, (_, i) => visitor(i + 1, i + 1 === forkAt)));
  return { world: rw.world, ids: rw.visitors.map((v) => v.id) };
}
const tiles = (ids: string[]): Map<string, Tile> => new Map(ids.map((id) => [id, { label: vlabel(id), promotedAs: null, pending: false }]));

describe('with no visitors the tab is the replay\'s', () => {
  it('gives the same layout and the same markup, row and column', () => {
    for (const orientation of ['row', 'column'] as const) {
      expect(layoutTab(real, { orientation, visitors: [] })).toEqual(layoutTab(real, { orientation }));
      expect(tabSvg(real, layoutTab(real, { orientation, visitors: [] }), { selected: 'n010' })).toBe(tabSvg(real, layoutTab(real, { orientation }), { selected: 'n010' }));
    }
    expect(visitorLaneWorld(real, [])).toBe(real);
  });
});

describe.each([[1], [3], [12]])('the lane with %i visitor wishes', (n) => {
  const { world, ids } = room(n);
  it('moves the visitor wishes off the trunk onto a lane opened at n010, beneath the canonical graph', () => {
    const drawn = visitorLaneWorld(world, ids);
    expect(drawn.branches.find((b) => b.id === VISITOR_LANE)).toMatchObject({ from_node: 'n010' });
    expect(world.nodes.filter((x) => x.branch === 'trunk' && ids.includes(x.id))).toHaveLength(n);
    expect(drawn.nodes.filter((x) => x.branch === VISITOR_LANE).map((x) => x.id)).toEqual(ids);
    for (const orientation of ['row', 'column'] as const) {
      const l = layoutTab(world, { orientation, visitors: ids });
      const at = (id: string) => l.nodes.find((x) => x.id === id)!;
      expect(l.nodes).toHaveLength(real.nodes.length + n);
      // The canonical nodes are where they were; the visitors' lane is below every canonical lane.
      const canonical = layoutTab(real, { orientation });
      for (const c of canonical.nodes) expect([at(c.id).x, at(c.id).y]).toEqual([c.x, c.y]);
      const lowest = Math.max(...canonical.nodes.map((x) => x.y));
      for (const id of ids) expect(at(id).y).toBeGreaterThan(lowest);
      expect(l.lanes.map((x) => x.branch).slice(0, 4)).toEqual(['trunk', 'b1', 'b2', 'b3']);
      expect(l.lanes.at(-1)!.branch).toBe(VISITOR_LANE);
      // No two wishes overlap.
      const boxes = l.nodes.map((x) => [x.x, x.y]);
      expect(new Set(boxes.map((b) => b.join(','))).size).toBe(boxes.length);
    }
  });
  it('is drawn as it stands once the page has set it on its lane: laning again changes nothing, and the layout and the drawing are the same', () => {
    const drawn = visitorLaneWorld(world, ids);
    expect(visitorLaneWorld(drawn, ids)).toBe(drawn);
    for (const orientation of ['row', 'column'] as const) {
      expect(layoutTab(drawn, { orientation })).toEqual(layoutTab(world, { orientation, visitors: ids }));
      const layout = layoutTab(drawn, { orientation });
      expect(tabSvg(drawn, layout, { selected: 'n010', tiles: tiles(ids) })).toBe(tabSvg(visitorLaneWorld(world, ids), layoutTab(world, { orientation, visitors: ids }), { selected: 'n010', tiles: tiles(ids) }));
    }
  });
  it('runs left to right from n010 in the row, one column apart, and top to bottom in the column', () => {
    const row = layoutTab(world, { orientation: 'row', visitors: ids });
    const xs = ids.map((id) => row.nodes.find((x) => x.id === id)!.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(row.nodes.filter((x) => ids.includes(x.id)).map((x) => x.y)).size).toBe(1);
    const col = layoutTab(world, { orientation: 'column', visitors: ids });
    const ys = ids.map((id) => col.nodes.find((x) => x.id === id)!.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    // The row grows past the 1440 box for a long lane (it scrolls), never shrinks below the replay's width.
    expect(row.width).toBeGreaterThanOrEqual(1174);
    expect(row.width).toBeGreaterThanOrEqual(n === 12 ? 2500 : 1174);
  });
  it('draws each as an ink tile with its number, not a thumbnail, and says what the lane is', () => {
    const svg = tabSvg(visitorLaneWorld(world, ids), layoutTab(world, { orientation: 'row', visitors: ids }), { selected: 'n010', tiles: tiles(ids) });
    for (const id of ids) {
      expect(svg).toContain(`data-node="${id}"`);
      expect(svg).not.toContain(`/world/thumbs/${id}.webp`);
      expect(svg).toContain(`>${vlabel(id)}</text>`);
    }
    expect((svg.match(/class="tile"/g) ?? []).length).toBe(n);
    expect(svg).toContain('Wishes from the room, after n010');
    expect(svg).toContain('>Visitors<');
  });
});

describe('keys across the lane', () => {
  // n010 with no other lane opened at it (the world before any promotion), so Down from n010 is the visitors' lane.
  const { world, ids } = room(3, 0, beforePromotions(real));
  it('walk from n010 into the lane and along it, in the row and in the column', () => {
    for (const orientation of ['row', 'column'] as const) {
      const l = layoutTab(world, { orientation, visitors: ids });
      const graph = { nodes: l.nodes, trunkFirst: l.trunkFirst, trunkLast: l.trunkLast };
      // The lane is a lane below the trunk: Down in a row, Right in a column, from n010.
      const down = keyAction(orientation, orientation === 'row' ? 'ArrowDown' : 'ArrowRight')!;
      const next = keyAction(orientation, orientation === 'row' ? 'ArrowRight' : 'ArrowDown')!;
      const prev = keyAction(orientation, orientation === 'row' ? 'ArrowLeft' : 'ArrowUp')!;
      const up = keyAction(orientation, orientation === 'row' ? 'ArrowUp' : 'ArrowLeft')!;
      expect(moveFocus(graph, 'n010', down)).toBe('v001');
      expect(moveFocus(graph, 'v001', next)).toBe('v002');
      expect(moveFocus(graph, 'v002', next)).toBe('v003');
      expect(moveFocus(graph, 'v003', next)).toBeNull();
      expect(moveFocus(graph, 'v003', prev)).toBe('v002');
      expect(moveFocus(graph, 'v001', prev)).toBe('n010');
      expect(moveFocus(graph, 'v001', up)).toBe('n010');
      // The trunk's own ends are still the trunk's.
      expect(moveFocus(graph, 'v002', keyAction(orientation, 'End')!)).toBe('n010');
    }
  });
});

describe('the promoted wish\'s "Room" branch and the visitors\' lane, both opened at n010 (the real world)', () => {
  const { world, ids } = room(3);
  const room4 = real.branches.find((b) => b.name === 'Room')!;
  const promoted = real.nodes.filter((n) => n.branch === room4.id).map((n) => n.id);
  it('draws the canonical Room branch first and the visitors\' lane beneath it, each joined to n010', () => {
    expect(room4.from_node).toBe('n010');
    for (const orientation of ['row', 'column'] as const) {
      const l = layoutTab(world, { orientation, visitors: ids });
      expect(l.lanes.map((x) => x.branch).slice(-2)).toEqual([room4.id, VISITOR_LANE]);
      expect(l.connectors.filter((c) => c.from === 'n010').map((c) => c.to)).toEqual([promoted[0], ids[0]]);
      const at = (id: string) => l.nodes.find((x) => x.id === id)!;
      expect(at(ids[0]!).y).toBeGreaterThan(Math.max(...promoted.map((id) => at(id).y)));
      // The promoted wish is a canonical node, drawn with its thumbnail; only the replayed rows are tiles.
      const svg = tabSvg(visitorLaneWorld(world, ids), l, { selected: 'n010', tiles: tiles(ids) });
      for (const id of promoted) expect(svg).toContain(`/world/thumbs/${id}.webp`);
      expect((svg.match(/class="tile"/g) ?? []).length).toBe(ids.length);
    }
  });
  it('keeps every label apart and off every wish in the row', () => {
    const l = layoutTab(world, { orientation: 'row', visitors: ids });
    const overlap = (a: ReturnType<typeof textBox>, b: ReturnType<typeof textBox>) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
    const boxes = l.texts.map((t) => ({ t, b: textBox(t) }));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(overlap(a.b, b.b), `${a.t.text} / ${b.t.text}`).toBe(false);
      for (const n of l.nodes) expect(overlap(a.b, { x1: n.x - 6, x2: n.x + G.thumbW + 6, y1: n.y - 6, y2: n.y + G.thumbH + 6 }), `${a.t.text} / ${n.id}`).toBe(false);
    }
  });
  it('walks Down from n010 to the Room branch, then on Down to the visitors\' lane, and back Up the same way', () => {
    for (const orientation of ['row', 'column'] as const) {
      const l = layoutTab(world, { orientation, visitors: ids });
      const graph = { nodes: l.nodes, trunkFirst: l.trunkFirst, trunkLast: l.trunkLast };
      const down = keyAction(orientation, orientation === 'row' ? 'ArrowDown' : 'ArrowRight')!;
      const up = keyAction(orientation, orientation === 'row' ? 'ArrowUp' : 'ArrowLeft')!;
      expect(moveFocus(graph, 'n010', down)).toBe(promoted[0]);
      expect(moveFocus(graph, promoted[0]!, down)).toBe('v001');
      expect(moveFocus(graph, 'v001', up)).toBe(promoted[0]);
      expect(moveFocus(graph, promoted[0]!, up)).toBe('n010');
    }
  });
});

describe('a visitor fork', () => {
  const { world, ids } = room(4, 3);
  it('keeps every totals line of the narrow column inside the drawing, the deep fork\'s too', () => {
    const l = layoutTab(world, { orientation: 'column', visitors: ids });
    const svg = tabSvg(visitorLaneWorld(world, ids), l, { selected: 'n010', tiles: tiles(ids) });
    const lines = [...svg.matchAll(/<g class="totals"[^>]*><text class="lab" x="([\d.]+)"[^>]*>([^<]*)<\/text>\s*<text class="lab" x="([\d.]+)"[^>]*>([^<]*)</g)];
    expect(lines.length).toBeGreaterThan(2);
    for (const m of lines) for (const [x, t] of [[m[1], m[2]], [m[3], m[4]]]) expect(Number(x) + t!.length * G.charW, t).toBeLessThanOrEqual(l.width);
  });
  it('drops into a lane of its own from the wish it forks at, and stops the price it contradicts', () => {
    const drawn = visitorLaneWorld(world, ids);
    const fork = drawn.branches.find((b) => b.id === 'vb1')!;
    expect(fork.from_node).toBe('v002');
    const l = layoutTab(world, { orientation: 'row', visitors: ids });
    expect(l.connectors.map((c) => [c.from, c.to])).toContainEqual(['v002', 'v003']);
    const at = (id: string) => l.nodes.find((x) => x.id === id)!;
    expect(at('v003').y).toBeGreaterThan(at('v002').y);
    expect(at('v004').y).toBe(at('v003').y);
    expect(l.lines.filter((x) => x.branch === 'vb1' && x.stoppedAt === 'v003').map((x) => x.owner)).toEqual(['n004']);
    const svg = tabSvg(drawn, l, { selected: 'n010', tiles: tiles(ids) });
    expect(svg).toContain('n004 stopped');
    expect(svg).toContain('Fork at v3');
    expect(svg).not.toContain('v003 stopped');
  });
  it('is the column\'s indented lane too, with the fork wish\'s words naming what it stopped', () => {
    const l = layoutTab(world, { orientation: 'column', visitors: ids });
    const at = (id: string) => l.nodes.find((x) => x.id === id)!;
    expect(at('v003').x).toBeGreaterThan(at('v002').x);
    expect(at('v003').y).toBeGreaterThan(at('v002').y);
    expect(at('v003').y).toBeLessThan(at('v004').y);
  });
});

describe('promoted and pending tiles', () => {
  const { world, ids } = room(2);
  it('mark a promoted wish and name the node it became, and say a pending one is still drafting', () => {
    const t = tiles(ids);
    t.set('v001', { label: 'v1', promotedAs: 'n011', pending: false });
    t.set('v002', { label: 'v2', promotedAs: null, pending: true });
    const svg = tabSvg(visitorLaneWorld(world, ids), layoutTab(world, { orientation: 'row', visitors: ids }), { selected: 'n010', tiles: t });
    expect(svg).toContain('as n011');
    expect(svg).toContain('class="tile-mark"');
    expect(svg).toContain('promoted as n011');
    expect(svg).toContain('class="tile is-pending"');
    expect(svg).toContain('>drafting<');
    expect(svg).toContain('its drafts still rendering');
  });
});

describe('a tab with no inline style', () => {
  it('draws the row at a fixed scale in its own width and height', () => {
    const { world, ids } = room(12);
    const l = layoutTab(world, { orientation: 'row', visitors: ids });
    const svg = tabSvg(visitorLaneWorld(world, ids), l, { selected: 'n010', tiles: tiles(ids), fixedScale: true });
    expect(svg).not.toMatch(/ style="/);
    expect(svg).toContain('tab-svg--fixed');
    expect(svg).toContain(`width="${Math.round(l.width * ROW_MIN_SCALE)}"`);
    expect(fixedScale(2900)).toBe(ROW_MIN_SCALE);
    expect(fixedScale(1174)).toBe(1);
    expect(fixedScale(1316)).toBeCloseTo(1174 / 1316, 5);
  });
  it('leaves the replay\'s own markup alone (its inline min-width is what the golden holds)', () => {
    const l = layoutTab(real, { orientation: 'row' });
    expect(tabSvg(real, l, { selected: 'n010' })).toContain(`style="min-width:${Math.round(l.width * ROW_MIN_SCALE)}px"`);
  });
});

describe('visitor numbers', () => {
  it('print v001 as v1 and leave canonical ids alone', () => {
    expect(vlabel('v001')).toBe('v1');
    expect(vlabel('v012')).toBe('v12');
    expect(vlabel('n010')).toBe('n010');
    expect(vtidy('Fork at v003 · contradicts n002, forks from v002')).toBe('Fork at v3 · contradicts n002, forks from v2');
  });
});
