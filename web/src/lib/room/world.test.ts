import { describe, expect, it } from 'vitest';
import { apply, standingGrants as engineStanding } from '@owd/engine/apply';
import { head } from '@owd/engine/graph';
import { ledger as engineLedger } from '@owd/engine/ledger';
import type { World } from '@owd/engine/schema';
import { stamp } from '@owd/engine/witness';
import { world as canonical } from '../world';
import type { VisitorRow } from './db';
import { outFor } from './testing/fakes';
import { laneBranch, ledger, roomWorld, standingGrants, visitorFromRow, type VisitorWish } from './world';

const T = Date.UTC(2026, 10, 3, 12);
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
  for (const v of vs) {
    const r = apply(world, { branch: lane, wish: v.wish, arbiter: v.arbiter, stamps: stamp(v.arbiter, new Date(v.witnessedAt)), source: 'visitor', id: v.id });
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
    const v = rw.world.nodes.filter((n) => n.source === 'visitor');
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
    expect(laneBranch(rw)).toBe('b4');
    expect(rw.world.branches.at(-1)).toMatchObject({ id: 'b4', name: 'fork at v002', from_node: 'v001' });
    expect(rw.visitors).toEqual([{ id: 'v001', branch: 'trunk' }, { id: 'v002', branch: 'b4' }, { id: 'v003', branch: 'b4' }]);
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

  it("is unchanged when the canonical world gains a room branch from n010 carrying the same wish (a promotion)", () => {
    const vs = [visitor(1, 'Let snow fall.', {}, { billed: { credits: 36, clipKey: null, succeeded: false } }), visitor(2, 'Let rain fall.')];
    const before = roomWorld(canonical, vs);
    // What engine witness will do: a named branch room from n010, no contradiction, and the promoted wish on it.
    const withBranch: World = { ...canonical, branches: [...canonical.branches, { id: 'b4', name: 'room', from_node: 'n010', inherited: engineLedger(canonical, 'trunk') }] };
    const promoted = apply(withBranch, { branch: 'b4', wish: vs[0]!.wish, arbiter: vs[0]!.arbiter, stamps: stamp(vs[0]!.arbiter, new Date(at(9))), source: 'visitor' }).world;
    expect(promoted.nodes.at(-1)).toMatchObject({ id: 'n011', branch: 'b4', parent: 'n010' });
    const after = roomWorld(promoted, vs);
    expect(laneBranch(after)).toBe('trunk');
    expect(ledger(after)).toEqual(ledger(before));
    expect(standingGrants(after)).toEqual(standingGrants(before));
    expect(after.visitors).toEqual(before.visitors);
  });

  it('refuses a canonical world whose trunk has moved past n010', () => {
    const moved = apply(canonical, { branch: 'trunk', wish: { text: 'x', paid_by: null, term: null }, arbiter: outFor('x'), stamps: stamp(outFor('x'), new Date(T)), source: 'seed' }).world;
    expect(() => roomWorld(moved, [])).toThrow("the room starts at n010, but the trunk's head is n011");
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
