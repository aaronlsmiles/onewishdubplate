import { describe, expect, it } from 'vitest';
import { CREDITS_LABEL, billView, figure, isForkFirst, markTaken, provenanceRows, regenText } from '../src/lib/bill';
import { ledgerAt } from '@owd/engine/apply';
import { world } from '../src/lib/world';
import { fixtureWorld } from './fixture';

describe('billView', () => {
  it('is ledgerAt for every node, and its standing list is as long as the standing count', () => {
    for (const n of world.nodes) {
      const v = billView(world, n);
      expect(v.totals).toEqual(ledgerAt(world, n.id));
      expect(v.standing).toHaveLength(v.totals.standing);
    }
  });

  it('opens owing on a fork first wish only: n006, n008, n009 and n011 (the first wish on Room, opened at n010)', () => {
    const owing = world.nodes.filter((n) => billView(world, n).owing !== null).map((n) => n.id);
    expect(owing).toEqual(['n006', 'n008', 'n009', 'n011']);
    expect(world.nodes.filter((n) => isForkFirst(world, n)).map((n) => n.id)).toEqual(owing);
  });

  it('opens owing on a fork\u2019s first wish only, in a fixture too: f1 yes, f2 no', () => {
    const w = fixtureWorld();
    const at = (id: string) => w.nodes.find((n) => n.id === id)!;
    expect(billView(w, at('f1')).owing).not.toBeNull();
    expect(billView(w, at('f2')).owing).toBeNull();
    expect(billView(w, at('g1')).owing).not.toBeNull();
    expect(billView(w, at('a4')).owing).toBeNull();
  });

  it('computes the opens-owing row live, so its credits are not the fork’s stored zero', () => {
    const n006 = world.nodes.find((n) => n.id === 'n006')!;
    const owing = billView(world, n006).owing!;
    expect(owing).toEqual(ledgerAt(world, 'n005'));
    expect(owing.credits).toBeGreaterThan(0);
    expect(world.branches.find((b) => b.id === 'b1')!.inherited.credits).toBe(0);
  });

  it('labels the credits as every take on the branch’s clips', () => {
    expect(CREDITS_LABEL).toBe("Runway credits on this branch's clips, every take included");
  });
});

describe('markTaken', () => {
  it('marks words that are in the wish, ignoring case, and keeps the rest', () => {
    expect(markTaken('Let it rain.', 'rain')).toEqual({ before: 'Let it ', hit: 'rain', after: '.' });
    expect(markTaken('Let the river run dry.', 'Run Dry')).toEqual({ before: 'Let the river ', hit: 'run dry', after: '.' });
  });
  it('returns null when the words are not in the wish', () => {
    expect(markTaken('Let it rain.', 'snow')).toBeNull();
    expect(markTaken('Let it rain.', '')).toBeNull();
  });
  it('finds the taken words inside the wish for every node of the real world', () => {
    for (const n of world.nodes) {
      const m = markTaken(n.wish.text, n.arbiter.price.taken_from);
      expect(m, n.id).not.toBeNull();
      expect(m!.before + m!.hit + m!.after).toBe(n.wish.text);
    }
  });
});

describe('provenanceRows', () => {
  it('gives one row per lane with the clip’s own seed, task id, credits and the hash from MEDIA.md', () => {
    for (const n of world.nodes) {
      const rows = provenanceRows(n);
      expect(rows.map((r) => r.lane)).toEqual(['wished', 'billed']);
      for (const r of rows) {
        expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(r.url.startsWith('https://media.studionephele.com/onewishdubplate/v1/clips/')).toBe(true);
        expect(r.taskId).toBe(n.lanes[r.lane].final!.task_id);
      }
    }
  });
  it('carries the logged reason for the two regenerated bills and for nothing else', () => {
    const withReason = world.nodes.flatMap((n) => provenanceRows(n).filter((r) => r.reason).map((r) => `${n.id}:${r.lane}`));
    expect(withReason).toEqual(['n006:billed', 'n010:billed']);
    expect(world.nodes.flatMap((n) => provenanceRows(n).filter((r) => r.regen > 0)).length).toBe(2);
    const n006 = provenanceRows(world.nodes.find((n) => n.id === 'n006')!)[1]!;
    expect(n006.reason).toBe('The billed lane drops the grant the wished lane shows, so the price has nothing to attach to');
  });
  it('prints the regeneration count, whatever it is', () => {
    expect(regenText(0, null)).toBe('No');
    expect(regenText(1, 'why')).toBe('1 regeneration: why');
    expect(regenText(3, null)).toBe('3 regenerations');
  });
});

describe('figure', () => {
  it('groups thousands', () => {
    expect(figure(2016)).toBe('2,016');
    expect(figure(17)).toBe('17');
  });
});
