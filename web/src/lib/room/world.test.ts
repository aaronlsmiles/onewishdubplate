import { describe, expect, it } from 'vitest';
import { addBranch, apply, standingGrants as engineStanding } from '@owd/engine/apply';
import { head } from '@owd/engine/graph';
import { ledger as engineLedger } from '@owd/engine/ledger';
import type { World } from '@owd/engine/schema';
import { stamp } from '@owd/engine/witness';
import { world as canonical } from '../world';
import type { VisitorRow } from './db';
import { outFor } from './testing/fakes';
import { beforePromotions } from './testing/pre-promotion';
import { laneBranch, ledger, roomWorld, standingGrants, visitorFromRow, type VisitorWish } from './world';

const T = Date.UTC(2026, 10, 3, 12);
/** The canonical world before any promotion: n010 the only wish a lane opens at, and no "Room" branch yet. */
const pre = beforePromotions(canonical);
const at = (n: number) => new Date(T + n * 60_000).toISOString();

function visitor(seq: number, text: string, over: Parameters<typeof outFor>[1] = {}, lanes: Partial<VisitorWish['lanes']> = {}): VisitorWish {
  const lane = { credits: 0, clipKey: null, succeeded: false };
  return {
    id: `v${String(seq).padStart(3, '0')}`, seq, wish: { text, paid_by: null, term: null }, arbiter: outFor(text, over), witnessedAt: at(seq),
    lanes: { wished: lane, billed: lane, ...lanes },
  };
}

/** The same wishes through the engine alone: apply() on the lane's head, the lane following each fork. */
function byHand(vs: VisitorWish[]): { world: World; lane: string } {
  let world = canonical;
  let lane = 'trunk';
  let forks = 0;
  for (const v of vs) {
    if (v.arbiter.verdict === 'fork') forks += 1;
    const r = apply(world, { branch: lane, wish: v.wish, arbiter: v.arbiter, stamps: stamp(v.arbiter, new Date(v.witnessedAt)), source: 'visitor', id: v.id, branchId: `vb${forks}` });
    world = r.world;
    lane = r.branch.id;
  }
  return { world, lane };
}

describe('the room world', () => {
  it('starts on the trunk at n010 with nothing replayed', () => {
    const rw = roomWorld(canonical, []);
    expect(laneBranch(rw)).toBe('trunk');
    expect(head(rw.world, 'trunk')?.id).toBe('n010');
    expect(ledger(rw)).toEqual(engineLedger(canonical, 'trunk'));
    expect(standingGrants(rw)).toEqual(engineStanding(canonical, 'trunk'));
  });

  it('puts the first wish on the trunk at n010 and each later one on the lane head, keeping the v ids', () => {
    const rw = roomWorld(canonical, [visitor(1, 'Let snow fall.'), visitor(2, 'Let rain fall.')]);
    // The replayed rows, by their v ids: a promoted canonical wish (n011 on "Room") has source "visitor" too, and is not one.
    const replayed = new Set(rw.visitors.map((x) => x.id));
    const v = rw.world.nodes.filter((n) => replayed.has(n.id));
    expect(v.map((n) => [n.id, n.branch, n.parent])).toEqual([['v001', 'trunk', 'n010'], ['v002', 'trunk', 'v001']]);
    expect(rw.visitors).toEqual([{ id: 'v001', branch: 'trunk' }, { id: 'v002', branch: 'trunk' }]);
    // Both drafts of every visitor wish start from n010's billed frame (call 73), not from the parent's.
    const n010 = canonical.nodes.find((n) => n.id === 'n010')!;
    for (const n of v) expect([n.lanes.wished.frame_in, n.lanes.billed.frame_in]).toEqual([n010.lanes.billed.frame_out, n010.lanes.billed.frame_out]);
  });

  it('is deterministic, whatever order the rows come in', () => {
    const vs = [visitor(1, 'Let snow fall.'), visitor(2, 'Let the yard be dry.', { verdict: 'fork', contradicts: 'n010' }), visitor(3, 'Let rain fall.')];
    const a = roomWorld(canonical, vs);
    expect(roomWorld(canonical, [vs[2]!, vs[0]!, vs[1]!])).toEqual(a);
    expect(roomWorld(structuredClone(canonical), structuredClone(vs))).toEqual(a);
  });

  it('forks on a contradiction and the lane follows the new branch', () => {
    const vs = [visitor(1, 'Let snow fall.'), visitor(2, 'Let the yard be dry.', { verdict: 'fork', contradicts: 'v001' }), visitor(3, 'Let rain fall.')];
    const rw = roomWorld(canonical, vs);
    expect(laneBranch(rw)).toBe('vb1');
    expect(rw.world.branches.at(-1)).toMatchObject({ id: 'vb1', name: 'fork at v002', from_node: 'v001' });
    expect(rw.visitors).toEqual([{ id: 'v001', branch: 'trunk' }, { id: 'v002', branch: 'vb1' }, { id: 'v003', branch: 'vb1' }]);
    expect(rw.world.nodes.find((n) => n.id === 'v003')?.parent).toBe('v002');
    // The fork stopped v001's grant on the lane; the trunk still stands on it.
    expect(standingGrants(rw).map((g) => g.id)).not.toContain('v001');
    expect(engineStanding(rw.world, 'trunk').map((g) => g.id)).toContain('v001');
  });

  it("equals the engine's ledger and standing grants on the same nodes, credits included", () => {
    const counted = { credits: 24, clipKey: 'onewishdubplate/room/v001-wished-x.mp4', succeeded: true };
    const vs = [
      visitor(1, 'Let snow fall.', {}, { wished: counted, billed: { credits: 36, clipKey: null, succeeded: false } }),
      visitor(2, 'Let the yard be dry.', { verdict: 'fork', contradicts: 'n010' }, { billed: { credits: 36, clipKey: null, succeeded: false } }),
      visitor(3, 'Let the lamps be lit, for one night.', { fields: { paid_by: 'nearest', term: 'one night' }, debt: { kind: 'once' } }),
    ];
    const rw = roomWorld(canonical, vs);
    const hand = byHand(vs);
    expect(laneBranch(rw)).toBe(hand.lane);
    const { credits, ...rest } = ledger(rw);
    const { credits: handCredits, ...handRest } = engineLedger(hand.world, hand.lane);
    expect(rest).toEqual(handRest);
    // By hand there are no clips; the room counts each lane's credits that were not given back.
    expect(credits).toBe(handCredits + 24 + 36 + 36);
    expect(ledger(rw)).toEqual(engineLedger(rw.world, rw.lane));
    expect(standingGrants(rw)).toEqual(engineStanding(hand.world, hand.lane));
  });

  it('carries no task id and no email hash into the world', () => {
    const rw = roomWorld(canonical, [visitor(1, 'Let snow fall.', {}, { wished: { credits: 24, clipKey: 'k', succeeded: true } })]);
    const n = rw.world.nodes.find((x) => x.id === 'v001')!;
    expect(n.lanes.wished.probe?.task_id).toBe('');
    expect(n).not.toHaveProperty('visitor');
    expect(n.status).toBe('probed');
  });

  it('names visitor forks vb1, vb2, ... in replay order, whatever the canonical branch count', () => {
    const vs = [
      visitor(1, 'Let snow fall.'),
      visitor(2, 'Let the yard be dry.', { verdict: 'fork', contradicts: 'v001' }),
      visitor(3, 'Let it snow again.', { verdict: 'fork', contradicts: 'v002' }),
    ];
    const rw = roomWorld(canonical, vs);
    expect(rw.visitors.map((v) => v.branch)).toEqual(['trunk', 'vb1', 'vb2']);
    expect(rw.world.branches.filter((b) => b.id.startsWith('vb')).map((b) => [b.id, b.from_node])).toEqual([['vb1', 'v001'], ['vb2', 'v002']]);
    // Canonical ids are untouched by them.
    expect(rw.world.branches.slice(0, canonical.branches.length)).toEqual(canonical.branches);
  });

  it('leaves every visitor branch id, the lane and its ledger unchanged when the canonical world gains a Room branch from n010 (a promotion)', () => {
    const vs = [
      visitor(1, 'Let snow fall.', {}, { billed: { credits: 36, clipKey: null, succeeded: false } }),
      visitor(2, 'Let the yard be dry.', { verdict: 'fork', contradicts: 'v001' }),
      visitor(3, 'Let rain fall.'),
      visitor(4, 'Let the lamps go out.', { verdict: 'fork', contradicts: 'v003' }),
    ];
    const before = roomWorld(pre, vs);
    // What engine witness does: a named branch Room from n010 (engine branch new), and the promoted wish on it.
    const opened = addBranch(pre, { name: 'Room', from: 'n010' });
    const promoted = apply(opened.world, { branch: opened.branch.id, wish: vs[0]!.wish, arbiter: vs[0]!.arbiter, stamps: stamp(vs[0]!.arbiter, new Date(at(9))), source: 'visitor' }).world;
    expect(promoted.nodes.at(-1)).toMatchObject({ id: 'n011', branch: opened.branch.id, parent: 'n010', source: 'visitor' });
    expect(promoted.nodes.at(-1)).not.toHaveProperty('visitor');
    const after = roomWorld(promoted, vs);
    expect(after.visitors).toEqual(before.visitors);
    expect(after.visitors.map((v) => v.branch)).toEqual(['trunk', 'vb1', 'vb1', 'vb2']);
    expect(laneBranch(after)).toBe(laneBranch(before));
    expect(laneBranch(after)).toBe('vb2');
    expect(ledger(after)).toEqual(ledger(before));
    expect(standingGrants(after)).toEqual(standingGrants(before));
    // The visitor nodes keep their parents and branches too.
    const shape = (rw: typeof after) => rw.world.nodes.filter((n) => n.source === 'visitor' && n.id.startsWith('v')).map((n) => [n.id, n.branch, n.parent]);
    expect(shape(after)).toEqual(shape(before));
  });

  it('replays the visitors on the trunk after n010 beside the promoted wish on "Room", which stays canonical and is never replayed', () => {
    const room = canonical.branches.find((b) => b.name === 'Room')!;
    const promoted = canonical.nodes.filter((n) => n.branch === room.id);
    expect(room.from_node).toBe('n010');
    expect(promoted.length).toBeGreaterThan(0);
    const rw = roomWorld(canonical, [visitor(1, 'Let snow fall.'), visitor(2, 'Let rain fall.')]);
    expect(laneBranch(rw)).toBe('trunk');
    expect(rw.visitors).toEqual([{ id: 'v001', branch: 'trunk' }, { id: 'v002', branch: 'trunk' }]);
    expect(rw.world.nodes.find((n) => n.id === 'v001')?.parent).toBe('n010');
    // The promoted wishes and their branch are exactly the canonical ones, and the lane's ledger never counts them.
    for (const n of promoted) expect(rw.world.nodes.find((x) => x.id === n.id)).toEqual(n);
    expect(rw.world.branches.find((b) => b.id === room.id)).toEqual(room);
    expect(ledger(rw)).toEqual(ledger(roomWorld(pre, [visitor(1, 'Let snow fall.'), visitor(2, 'Let rain fall.')])));
  });

  it('starts its scenarios from the world before any promotion', () => {
    expect(pre.nodes.map((n) => n.id)).toEqual(['n001', 'n002', 'n003', 'n004', 'n005', 'n006', 'n007', 'n008', 'n009', 'n010']);
    expect(pre.branches.map((b) => b.id)).toEqual(['trunk', 'b1', 'b2', 'b3']);
    expect(pre.nodes.every((n) => n.source === 'seed')).toBe(true);
  });

  it('refuses a canonical world whose trunk has moved past n010', () => {
    const moved = apply(canonical, { branch: 'trunk', wish: { text: 'x', paid_by: null, term: null }, arbiter: outFor('x'), stamps: stamp(outFor('x'), new Date(T)), source: 'seed' });
    expect(() => roomWorld(moved.world, [])).toThrow(`the room starts at n010, but the trunk's head is ${moved.node.id}`);
  });
});

describe('visitorFromRow', () => {
  const row = (over: Partial<VisitorRow> = {}): VisitorRow => ({
    id: 'v001', seq: 1, email_hash: 'a'.repeat(64), created_ms: T, reading_day: '2026-11-03', status: 'done', lane_head_seq: 0,
    wish_json: JSON.stringify({ text: 'Let snow fall.', paid_by: null, term: null }), arbiter_json: JSON.stringify(outFor('Let snow fall.')),
    witnessed_at: at(1), branch: 'trunk',
    wished_task_id: 't1', wished_status: 'succeeded', wished_clip_key: 'k1', wished_credits: 24, wished_refunded_ms: null,
    billed_task_id: null, billed_status: 'failed', billed_clip_key: null, billed_credits: 36, billed_refunded_ms: T,
    credits_day: '2026-11-03', credits_month: '2026-11', reading_refunded_ms: null, refund_token: null, claude_in: 1, claude_out: 1, last_polled_ms: 0, promoted_as: null, ...over,
  });
  it('counts a lane its credits unless they were given back, and its clip only once it succeeded', () => {
    expect(visitorFromRow(row()).lanes).toEqual({ wished: { credits: 24, clipKey: 'k1', succeeded: true }, billed: { credits: 0, clipKey: null, succeeded: false } });
    expect(visitorFromRow(row({ wished_status: 'running' })).lanes.wished).toEqual({ credits: 24, clipKey: null, succeeded: false });
  });
  it('throws on a row whose JSON does not parse as a wish and an answer', () => {
    expect(() => visitorFromRow(row({ arbiter_json: '{"verdict":"ok"}' }))).toThrow();
    expect(() => visitorFromRow(row({ wish_json: 'nope' }))).toThrow();
  });
});
