import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyAction, moveFocus } from '../src/lib/keys';
import type { KeyAction, Orientation } from '../src/lib/keys';
import { G, layoutTab, orderLanes, tabSvg, wrap } from '../src/lib/timeline';
import { world as real } from '../src/lib/world';
import { fixtureWorld } from './fixture';

const golden = (name: string) => new URL(`./golden/${name}`, import.meta.url);
function matchesGolden(name: string, actual: string): void {
  if (process.env.UPDATE_GOLDEN === '1') writeFileSync(golden(name), `${actual}\n`);
  expect(existsSync(golden(name)), `${name} is missing: run UPDATE_GOLDEN=1 npm test -w web`).toBe(true);
  expect(`${actual}\n`).toBe(readFileSync(golden(name), 'utf8'));
}

describe('the real tab', () => {
  it('orders lanes by fork position, then id', () => {
    expect(orderLanes(real).map((b) => b.id)).toEqual(['trunk', 'b1', 'b2', 'b3']);
  });

  it('puts the trunk across and each fork in a lane below its wish (row)', () => {
    const l = layoutTab(real, { orientation: 'row' });
    const at = (id: string) => l.nodes.find((n) => n.id === id)!;
    expect(l.nodes).toHaveLength(10);
    expect(['n001', 'n002', 'n003', 'n004', 'n005', 'n007', 'n010'].map((id) => at(id).col)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(['n001', 'n010'].map((id) => at(id).y)).toEqual([G.topPad, G.topPad]);
    // b1 opens at n005, so its wish sits one column on; b2 and b3 open at n007.
    expect([at('n006').col, at('n008').col, at('n009').col]).toEqual([5, 6, 6]);
    expect(at('n006').y).toBeGreaterThan(at('n005').y);
    expect(at('n008').y).toBeGreaterThan(at('n006').y);
    expect(at('n009').y).toBeGreaterThan(at('n008').y);
    expect(l.connectors.map((c) => [c.from, c.to])).toEqual([['n005', 'n006'], ['n007', 'n008'], ['n007', 'n009']]);
    expect(l.width).toBeGreaterThanOrEqual(G.rowWidth);
  });

  it('draws one line per standing price and a tick on each stopped one', () => {
    const l = layoutTab(real, { orientation: 'row' });
    const lane = (b: string) => l.lines.filter((x) => x.branch === b);
    expect(lane('trunk').map((x) => x.owner)).toEqual(['n001', 'n002', 'n004', 'n005', 'n007', 'n010']);
    expect(lane('trunk').every((x) => x.stoppedAt === null)).toBe(true);
    expect(lane('b1').filter((x) => x.stoppedAt).map((x) => [x.owner, x.stoppedAt])).toEqual([['n002', 'n006']]);
    expect(lane('b2').filter((x) => x.stoppedAt).map((x) => [x.owner, x.stoppedAt])).toEqual([['n001', 'n008']]);
    expect(lane('b3').filter((x) => x.stoppedAt).map((x) => [x.owner, x.stoppedAt])).toEqual([['n004', 'n009']]);
    // The lines still crossing a lane's last wish are that branch's standing count.
    for (const t of l.lanes) expect(lane(t.branch).filter((x) => x.stoppedAt === null)).toHaveLength(t.totals.standing);
  });

  it('shows each branch end totals from ledgerAt', () => {
    const l = layoutTab(real, { orientation: 'row' });
    expect(l.lanes.map((x) => [x.branch, x.totals.wishes, x.totals.standing])).toEqual([['trunk', 7, 6], ['b1', 6, 4], ['b2', 7, 5], ['b3', 7, 5]]);
  });

  it('matches the golden SVG, row and column', () => {
    matchesGolden('tab-row.svg', tabSvg(real, layoutTab(real, { orientation: 'row' }), { selected: 'n010' }));
    matchesGolden('tab-column.svg', tabSvg(real, layoutTab(real, { orientation: 'column' }), { selected: 'n010' }));
  });

  it('runs the trunk down the left in the column and indents the forks', () => {
    const l = layoutTab(real, { orientation: 'column' });
    const at = (id: string) => l.nodes.find((n) => n.id === id)!;
    const trunk = ['n001', 'n002', 'n003', 'n004', 'n005', 'n007', 'n010'].map(at);
    expect(new Set(trunk.map((n) => n.x)).size).toBe(1);
    expect(trunk.map((n) => n.y)).toEqual([...trunk.map((n) => n.y)].sort((a, b) => a - b));
    for (const f of ['n006', 'n008', 'n009']) expect(at(f).x).toBeGreaterThan(at('n001').x);
    // A fork's wishes follow the wish they fork at.
    expect(at('n006').y).toBeGreaterThan(at('n005').y);
    expect(at('n006').y).toBeLessThan(at('n007').y);
    expect(at('n009').y).toBeLessThan(at('n010').y);
    expect(l.width).toBe(G.colWidth);
  });
});

describe('the fixture tab', () => {
  const w = fixtureWorld();
  it('has the trunk and two fork lanes in fork order', () => {
    expect(orderLanes(w).map((b) => b.id)).toEqual(['trunk', 'b1', 'b2']);
    const l = layoutTab(w, { orientation: 'row' });
    expect(l.nodes.map((n) => [n.id, n.lane, n.col])).toEqual([
      ['a1', 0, 0], ['a2', 0, 1], ['a3', 0, 2], ['a4', 0, 3], ['f1', 1, 2], ['f2', 1, 3], ['g1', 2, 3],
    ]);
  });
  it('ends a contradicted charge in a tick at the fork that contradicts it, and not before', () => {
    const l = layoutTab(w, { orientation: 'row' });
    const f1 = l.nodes.find((n) => n.id === 'f1')!;
    const stopped = l.lines.filter((x) => x.stoppedAt !== null);
    expect(stopped.map((x) => [x.branch, x.owner, x.stoppedAt])).toEqual([['b1', 'a1', 'f1'], ['b2', 'a3', 'g1']]);
    // a1's stopped line in b1 ends at f1's left edge or a short stub from the rail, whichever is longer.
    const a1 = stopped[0]!;
    expect(a1.x2).toBe(Math.max(a1.x1 + 8, f1.x));
    // Live lines come first in a lane, so the stopped ones sit below them.
    const b1 = l.lines.filter((x) => x.branch === 'b1');
    expect(b1.findIndex((x) => x.stoppedAt !== null)).toBe(b1.length - 1);
  });
  it('is also laid out in the column', () => {
    const l = layoutTab(w, { orientation: 'column' });
    expect(l.nodes).toHaveLength(7);
    expect(l.lines.filter((x) => x.stoppedAt !== null)).toHaveLength(2);
  });
});

describe('keys', () => {
  const all: KeyAction[] = ['prev', 'next', 'up', 'down'];
  it.each([['real', real], ['fixture', fixtureWorld()]] as const)('reach every wish by keys alone (%s, both orientations)', (_n, world) => {
    for (const orientation of ['row', 'column'] as Orientation[]) {
      const layout = layoutTab(world, { orientation });
      const seen = new Set<string>([layout.trunkFirst]);
      const queue = [layout.trunkFirst];
      while (queue.length) {
        const id = queue.shift()!;
        for (const a of all) {
          const to = moveFocus(layout, id, a);
          if (to && !seen.has(to)) {
            seen.add(to);
            queue.push(to);
          }
        }
      }
      expect([...seen].sort()).toEqual(world.nodes.map((n) => n.id).sort());
    }
  });

  it('maps the arrows by orientation, and Home, End, Enter and Space', () => {
    expect(keyAction('row', 'ArrowRight')).toBe('next');
    expect(keyAction('row', 'ArrowDown')).toBe('down');
    expect(keyAction('column', 'ArrowDown')).toBe('next');
    expect(keyAction('column', 'ArrowRight')).toBe('down');
    expect(keyAction('column', 'ArrowLeft')).toBe('up');
    expect(keyAction('row', 'Home')).toBe('first');
    expect(keyAction('row', 'End')).toBe('last');
    expect(keyAction('row', 'Enter')).toBe('select');
    expect(keyAction('row', ' ')).toBe('select');
    expect(keyAction('row', 'a')).toBeNull();
  });

  it('walks along a branch, changes lane at a fork and jumps to the trunk ends', () => {
    const l = layoutTab(real, { orientation: 'row' });
    expect(moveFocus(l, 'n005', 'next')).toBe('n007');
    expect(moveFocus(l, 'n007', 'next')).toBe('n010');
    expect(moveFocus(l, 'n010', 'next')).toBeNull();
    expect(moveFocus(l, 'n006', 'prev')).toBe('n005');
    expect(moveFocus(l, 'n005', 'down')).toBe('n006');
    expect(moveFocus(l, 'n007', 'down')).toBe('n008');
    expect(moveFocus(l, 'n008', 'down')).toBe('n009');
    expect(moveFocus(l, 'n009', 'up')).toBe('n008');
    expect(moveFocus(l, 'n008', 'up')).toBe('n007');
    expect(moveFocus(l, 'n002', 'down')).toBeNull();
    expect(moveFocus(l, 'n006', 'first')).toBe('n001');
    expect(moveFocus(l, 'n001', 'last')).toBe('n010');
  });
});

describe('markup', () => {
  it('marks exactly one wish pressed and focusable, labels each with its words and branch, and escapes text', () => {
    const w = fixtureWorld();
    w.nodes[0]!.wish.text = 'A <b>&"quoted"</b> wish';
    const svg = tabSvg(w, layoutTab(w, { orientation: 'row' }), { selected: 'a2' });
    expect(svg.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(svg).toContain('data-node="a2"');
    expect(svg).toMatch(/tabindex="0"[^>]*aria-pressed="true"[^>]*data-node="a2"/);
    expect(svg).toContain('aria-label="A &lt;b&gt;&amp;&quot;quoted&quot;&lt;/b&gt; wish Wish a1, trunk."');
    expect(svg).not.toContain('<b>');
  });
  it('wraps the wish words in the column', () => {
    expect(wrap('Run a river beside the track, and let the buildings pay for it.', 30, 2)).toEqual(['Run a river beside the track,', 'and let the buildings pay for…']);
    expect(wrap('Let it rain.', 30, 2)).toEqual(['Let it rain.']);
  });
});
