import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { history } from '@owd/engine/graph';
import { LEDGER_RULES, ledger, stopIndexes } from '@owd/engine/ledger';
import { describe, expect, it } from 'vitest';
import { chargesOn, finding, historyAt, ledgerAt, opensOwing, sentenceCount, standingAt } from '../src/lib/facts';
import { world as real } from '../src/lib/world';
import { fixtureWorld } from './fixture';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const worlds = { real, fixture: fixtureWorld() };

describe.each(Object.entries(worlds))('%s world', (_name, world) => {
  it('ledgerAt at a branch head equals ledger()', () => {
    for (const b of world.branches) {
      const hist = history(world, b.id);
      expect(ledgerAt(world, b.id, hist[hist.length - 1]!.id)).toEqual(ledger(world, b.id));
    }
  });

  it('ledgerAt is pure and cuts at the node, the node included', () => {
    const before = JSON.stringify(world);
    for (const b of world.branches) {
      history(world, b.id).forEach((n, i) => {
        expect(ledgerAt(world, b.id, n.id).wishes).toBe(i + 1);
        expect(historyAt(world, b.id, n.id).at(-1)?.id).toBe(n.id);
      });
    }
    expect(JSON.stringify(world)).toBe(before);
  });

  it('standingAt agrees with ledgerAt().standing at every node of every branch', () => {
    for (const b of world.branches) {
      for (const n of history(world, b.id)) {
        const list = standingAt(world, b.id, n.id);
        expect(list.length, `${b.id} at ${n.id}`).toBe(ledgerAt(world, b.id, n.id).standing);
        expect(new Set(list.map((s) => s.node)).size).toBe(list.length);
      }
    }
  });

  it('derives charge-wishes from the engine\u2019s stop rule, and lists the same ids as a direct reading of it', () => {
    for (const b of world.branches) {
      const full = history(world, b.id);
      const charges = chargesOn(world, b.id);
      for (const n of full) {
        const cut = historyAt(world, b.id, n.id);
        const len = cut.length;
        const sum = charges.filter((c) => c.index < len).reduce((t, c) => t + Math.max(0, Math.min(c.stopIndex ?? len, len) - c.index - 1), 0);
        expect(sum, `${b.id} at ${n.id}`).toBe(ledgerAt(world, b.id, n.id).charge_wishes);
        const stops = stopIndexes(cut, LEDGER_RULES);
        const direct = cut.filter((x) => x.arbiter.debt.kind === 'standing' && !stops.has(x.id)).map((x) => x.id);
        expect(standingAt(world, b.id, n.id).map((s) => s.node)).toEqual(direct);
      }
    }
  });

  it('the opens-owing row of a fork is ledgerAt(parent branch, from_node), and the trunk has none', () => {
    for (const b of world.branches) {
      if (b.from_node === null) {
        expect(opensOwing(world, b.id)).toBeNull();
        continue;
      }
      const parent = history(world, b.id).find((n) => n.id === b.from_node)!;
      expect(opensOwing(world, b.id)).toEqual(ledgerAt(world, parent.branch, b.from_node));
    }
  });

  it('throws for a node outside the branch', () => {
    const other = world.nodes.find((n) => n.branch !== 'trunk')!;
    expect(() => ledgerAt(world, 'trunk', other.id)).toThrow(/not in the history/);
  });
});

describe('the fixture', () => {
  const w = fixtureWorld();
  it('stops a contradicted charge at the fork that contradicts it', () => {
    expect(ledgerAt(w, 'b1', 'f1')).toMatchObject({ wishes: 3, standing: 1 }); // a1 stopped, a3 not yet taken; f1 itself stands
    expect(standingAt(w, 'b1', 'f1').map((s) => s.node)).toEqual(['f1']);
    expect(standingAt(w, 'b1', 'a2').map((s) => [s.node, s.stoppedAt])).toEqual([['a1', 'f1']]);
    expect(standingAt(w, 'trunk', 'a4').map((s) => [s.node, s.stoppedAt])).toEqual([['a1', null], ['a3', null]]);
    expect(standingAt(w, 'b2', 'g1').map((s) => s.node)).toEqual(['a1', 'g1']);
  });
  it('opens b1 owing what the trunk owed at a2 and b2 at a3', () => {
    expect(opensOwing(w, 'b1')).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 40 });
    expect(opensOwing(w, 'b2')).toEqual({ wishes: 3, standing: 2, charge_wishes: 2, credits: 60 });
  });
  it('reads its finding from the trunk', () => {
    expect(finding(w)).toBe('Four wishes on the trunk: 2 prices still standing, billed 4 times.');
  });
});

describe('finding', () => {
  it('spells the opening count up to ten and then uses figures, with singulars', () => {
    expect(sentenceCount(7)).toBe('Seven');
    expect(sentenceCount(10)).toBe('Ten');
    expect(sentenceCount(11)).toBe('11');
  });
  it('reads "Seven wishes on the trunk: 6 prices still standing, billed 17 times." for the real world', () => {
    expect(finding(real)).toBe('Seven wishes on the trunk: 6 prices still standing, billed 17 times.');
  });
  it('equals the CLI ledger figures for the trunk', () => {
    const out = execFileSync('node', ['engine/src/cli.ts', 'ledger', '--branch', 'trunk', '--world', 'web/src/data/world.json'], { cwd: repo, encoding: 'utf8' });
    const m = /wishes (\d+) · standing (\d+) · charge-wishes (\d+)/.exec(out);
    expect(m, out).not.toBeNull();
    const [, wishes, standing, charge] = m!.map(Number);
    expect(finding(real)).toBe(`${sentenceCount(wishes!)} wishes on the trunk: ${standing} prices still standing, billed ${charge} times.`);
  });
});
