import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyAction, moveFocus } from '../src/lib/keys';
import type { KeyAction, Orientation } from '../src/lib/keys';
import { G, isKeptBranch, LOOP, layoutTab, loopPath, orderLanes, tabSvg, textBox, units, wrap } from '../src/lib/timeline';
import { world as real } from '../src/lib/world';
import { fixtureWorld, node } from './fixture';

const golden = (name: string) => new URL(`./golden/${name}`, import.meta.url);
function matchesGolden(name: string, actual: string): void {
  if (process.env.UPDATE_GOLDEN === '1') writeFileSync(golden(name), `${actual}\n`);
  expect(existsSync(golden(name)), `${name} is missing: run UPDATE_GOLDEN=1 npm test -w web`).toBe(true);
  expect(`${actual}\n`).toBe(readFileSync(golden(name), 'utf8'));
}

describe('the real tab', () => {
  it('orders lanes by fork position, then id', () => {
    // b4 is "Room", opened at n010 for the first promoted visitor wish (n011): the last fork position, so the last lane.
    expect(orderLanes(real).map((b) => b.id)).toEqual(['trunk', 'b1', 'b2', 'b3', 'b4']);
  });

  it('puts the trunk across and each fork in a lane below its wish (row)', () => {
    const l = layoutTab(real, { orientation: 'row' });
    const at = (id: string) => l.nodes.find((n) => n.id === id)!;
    expect(l.nodes).toHaveLength(11);
    expect(['n001', 'n002', 'n003', 'n004', 'n005', 'n007', 'n010'].map((id) => at(id).col)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(['n001', 'n010'].map((id) => at(id).y)).toEqual([G.topPad, G.topPad]);
    // b1 opens at n005, so its wish sits one column on; b2 and b3 open at n007, b4 (Room) at n010.
    expect([at('n006').col, at('n008').col, at('n009').col, at('n011').col]).toEqual([5, 6, 6, 7]);
    expect(at('n006').y).toBeGreaterThan(at('n005').y);
    expect(at('n008').y).toBeGreaterThan(at('n006').y);
    expect(at('n009').y).toBeGreaterThan(at('n008').y);
    expect(at('n011').y).toBeGreaterThan(at('n009').y);
    expect(l.connectors.map((c) => [c.from, c.to])).toEqual([['n005', 'n006'], ['n007', 'n008'], ['n007', 'n009'], ['n010', 'n011']]);
    // n011 sits one column past the trunk's end, so the row is drawn wider than its box and fits it scaled (never below ROW_MIN_SCALE).
    expect(l.width).toBe(G.pitch * 7 + G.thumbW + 36 + G.totalsW);
    expect(l.height).toBeLessThanOrEqual(470); // five lanes; about 530 with the card's header and padding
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
    expect(l.lanes.map((x) => [x.branch, x.totals.wishes, x.totals.standing])).toEqual([['trunk', 7, 6], ['b1', 6, 4], ['b2', 7, 5], ['b3', 7, 5], ['b4', 8, 7]]);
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
    expect(layoutTab(real, { orientation: 'column', width: 730 }).width).toBe(730);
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
    const a1 = stopped[0]!;
    // A stopped price arrives at the rail from the left, so nothing of it crosses the live lines to the right.
    const rail = f1.x - G.railGap;
    expect(a1.x2).toBe(rail);
    expect(a1.x1).toBe(rail - G.stub);
  });
  it('is also laid out in the column', () => {
    const l = layoutTab(w, { orientation: 'column' });
    expect(l.nodes).toHaveLength(7);
    expect(l.lines.filter((x) => x.stoppedAt !== null)).toHaveLength(2);
  });
});

describe('a kept branch is named for what it is, not called a fork (decision 1, Phase 7)', () => {
  const totalsHeads = (svg: string) => [...svg.matchAll(/<g class="totals" data-lane="([^"]+)">\s*<text class="(?:cap|lab)"[^>]*>([^<]*)</g)].map((m) => [m[1]!, m[2]!] as const);
  it('the real world: Room says where its wishes came from and heads its totals "Room"; the real forks keep "This fork"', () => {
    const room = real.branches.find((b) => b.name === 'Room')!;
    expect(isKeptBranch(real, room.id)).toBe(true);
    for (const b of real.branches.filter((x) => x.from_node !== null && x.id !== room.id)) expect(isKeptBranch(real, b.id)).toBe(false);
    const row = layoutTab(real, { orientation: 'row' });
    const notes = row.texts.filter((t) => t.lane === room.id).map((t) => t.text);
    expect(notes).toEqual(['Room', 'Wishes kept from the room · from n010']);
    expect(row.texts.some((t) => t.text.startsWith('Forks from'))).toBe(false);
    for (const [layout, label] of [[row, 'row'], [layoutTab(real, { orientation: 'column', width: 730 }), 'wide column']] as const) {
      const heads = new Map(totalsHeads(tabSvg(real, layout, { selected: 'n010' })));
      expect(heads.get(room.id), label).toBe('Room');
      for (const b of ['b1', 'b2', 'b3']) expect(heads.get(b), `${label} ${b}`).toBe('This fork');
      expect(heads.get('trunk'), label).toBe('Trunk');
    }
  });
  it('a fixture with a second named kept branch: each takes its own name, and the fork beside them stays a fork', () => {
    const w = fixtureWorld();
    w.branches.push({ id: 'b3', name: 'garden', from_node: 'a4', inherited: { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 } });
    const k1 = node('k1', 'b3', 8, 'standing');
    k1.parent = 'a4';
    w.nodes.push(k1);
    expect(isKeptBranch(w, 'b3')).toBe(true);
    expect(isKeptBranch(w, 'b1')).toBe(false);
    expect(isKeptBranch(w, 'trunk')).toBe(false);
    const row = layoutTab(w, { orientation: 'row' });
    expect(row.texts.filter((t) => t.lane === 'b3').map((t) => t.text)).toEqual(['Garden', 'Wishes kept from the room · from a4']);
    expect(row.texts.find((t) => t.lane === 'b1' && t.kind === 'note')!.text).toMatch(/^Contradicts a1/);
    const heads = new Map(totalsHeads(tabSvg(w, row, { selected: 'a4' })));
    expect([heads.get('b3'), heads.get('b1'), heads.get('b2')]).toEqual(['Garden', 'This fork', 'This fork']);
    // The narrow column already names every branch: the kept one by its name, the fork by "Fork at".
    const narrow = tabSvg(w, layoutTab(w, { orientation: 'column' }), { selected: 'a4' });
    expect(narrow).toContain('>Garden: ');
    expect(narrow).toContain('>Fork at f1: ');
  });
});

describe('the wide column\'s totals never overlap', () => {
  it('with lanes hanging from a lane\'s last wish (Room from n010), at 575 and 730', () => {
    for (const width of [575, 730]) {
      const l = layoutTab(real, { orientation: 'column', width });
      const blocks = l.lanes.map((x) => ({ b: x.branch, y1: x.totalsAt.y, y2: x.totalsAt.y + 72 })).sort((a, b) => a.y1 - b.y1);
      for (let i = 1; i < blocks.length; i++) expect(blocks[i]!.y1, `${blocks[i - 1]!.b} / ${blocks[i]!.b} at ${width}`).toBeGreaterThanOrEqual(blocks[i - 1]!.y2);
    }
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
    expect(svg).toContain('aria-label="A &lt;b&gt;&amp;&quot;quoted&quot;&lt;/b&gt; wish Wish a1, Trunk."');
    expect(svg).not.toContain('<b>');
  });
  it('honours one line, cuts an over-long word and keeps short text whole', () => {
    expect(wrap('one two three four', 8, 1)).toEqual(['one two…']);
    expect(wrap('abcdefghijklmnop qrs', 8, 3)).toEqual(['abcdefg…', 'qrs']);
    expect(wrap('', 8, 2)).toEqual([]);
  });
  it('breaks full-width text between characters, by the width it draws (an all-Chinese wish is one unspaced run)', () => {
    const zh = '愿每一扇门都通向一座花园，愿雨声为整座房子打着节拍。';
    const lines = wrap(zh, 14, 3);
    expect(lines).toHaveLength(3);
    for (const ln of lines) expect(units(ln)).toBeLessThanOrEqual(14);
    expect(lines[2]!.endsWith('…')).toBe(true);
    expect(wrap('愿雨', 14, 2)).toEqual(['愿雨']);
    expect(wrap('Rain 雨 rain', 14, 2)).toEqual(['Rain 雨 rain']);
  });
  it('keeps a chain of ten nested forks inside the column drawing, at every column width (no tile past the edge, no negative hit width)', () => {
    const w = fixtureWorld();
    let from = 'a2';
    for (let i = 1; i <= 10; i++) {
      const id = `d${i}`;
      w.branches.push({ id: `c${i}`, name: `fork at ${id}`, from_node: from, inherited: w.branches[0]!.inherited });
      const n = node(id, `c${i}`, 10 + i, 'standing', 'a1');
      n.parent = from;
      w.nodes.push(n);
      from = id;
    }
    for (const width of [324, 575, 730]) {
      const l = layoutTab(w, { orientation: 'column', width });
      for (const n of l.nodes) expect(n.x + G.thumbW, `${n.id} at ${width}`).toBeLessThanOrEqual(width);
      expect(tabSvg(w, l, { selected: 'a1' })).not.toMatch(/width="-/);
    }
  });
  it('wraps the wish words in the column', () => {
    expect(wrap('Run a river beside the track, and let the buildings pay for it.', 30, 2)).toEqual(['Run a river beside the track,', 'and let the buildings pay for…']);
    expect(wrap('Let it rain.', 30, 2)).toEqual(['Let it rain.']);
  });
});

describe('text and the loop never collide', () => {
  const overlap = (a: ReturnType<typeof textBox>, b: ReturnType<typeof textBox>) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  // A fixture where a fork opens at column 1 and another at column 2, and a lane with two stopped prices.
  const tight = () => {
    const w = fixtureWorld();
    w.branches[1]!.from_node = 'a1'; // b1 now opens at column 1, so its note has room for little
    const f1 = w.nodes.find((n) => n.id === 'f1')!;
    f1.parent = 'a1';
    f1.arbiter.contradicts = 'a1';
    return w;
  };
  it.each([['real', real], ['fixture', tight()]] as const)('keeps lane notes and stopped labels apart and off the wishes (%s)', (_n, world) => {
    const l = layoutTab(world, { orientation: 'row' });
    const boxes = l.texts.map((t) => ({ t, b: textBox(t) }));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) expect(overlap(a.b, b.b), `${a.t.text} / ${b.t.text}`).toBe(false);
      for (const n of l.nodes) {
        const node = { x1: n.x - 6, x2: n.x + G.thumbW + 6, y1: n.y - 6, y2: n.y + G.thumbH + 6 };
        expect(overlap(a.b, node), `${a.t.text} / ${n.id}`).toBe(false);
      }
      expect(a.b.x1, a.t.text).toBeGreaterThanOrEqual(0);
    }
  });
  it('stacks two stopped labels in one lane without overlap', () => {
    const w = fixtureWorld();
    // f2 also contradicts (a1 is already stopped; a3 is a standing charge in b1's history): a lane with two stopped prices.
    const f2 = w.nodes.find((n) => n.id === 'f2')!;
    f2.arbiter.contradicts = 'a3';
    f2.arbiter.verdict = 'fork';
    const l = layoutTab(w, { orientation: 'row' });
    const stopped = l.texts.filter((t) => t.kind === 'stopped' && t.lane === 'b1');
    expect(stopped.length).toBeGreaterThanOrEqual(1);
    const boxes = stopped.map(textBox);
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(overlap(a, b)).toBe(false);
  });
  it('keeps every loop clear of every label: the number is inside the thumbnail, the words start beyond the loop', () => {
    expect(LOOP.row.ry).toBeLessThan(G.thumbH / 2 + 6);
    // The loop's right-hand reach is less than the column tab's gap to its words (thumbnail + 10).
    expect(LOOP.column.rx + 1.25).toBeLessThan(G.thumbW / 2 + 10);
    const d = loopPath(48, 27, 'column');
    expect(d).toContain(`A${LOOP.column.rx} ${LOOP.column.ry}`);
  });
});
