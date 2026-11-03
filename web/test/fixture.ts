import type { Node, World } from '@owd/engine/schema';

/** A node with just what the ledger and the layout read. */
export function node(id: string, branch: string, order: number, debt: 'once' | 'standing', contradicts: string | null = null, credits = 10): Node {
  const clip = (c: number) => ({ path: `world/clips/${id}.mp4`, task_id: 't', model: 'gen4.5', seconds: 5, seed: 1, credits: c, regen: 0 });
  const lane = (frame: string) => ({ frame_in: frame, final: clip(credits), frame_out: `world/frames/${id}-last.png` });
  return {
    id,
    branch,
    parent: null,
    order,
    wish: { text: `wish ${id}`, paid_by: null, term: null },
    arbiter: {
      reading: `reading ${id}`,
      fields: { paid_by: 'nearest', term: 'forever' },
      verdict: contradicts ? 'fork' : 'accrete',
      contradicts,
      grant: { text: `grant ${id}`, prompt: 'p', at_seconds: 0 },
      price: { text: `price ${id}`, taken_from: 'wish', prompt: 'p', at_seconds: 1 },
      debt: { kind: debt },
      reasoning: `because ${id}`,
    },
    witnessed_at: '2026-11-01T00:00:00.000Z',
    t_grant: '2026-11-01T00:00:00.000Z',
    t_price: '2026-11-01T00:00:00.000Z',
    lanes: { wished: lane('world/frames/genesis.png'), billed: lane('world/frames/genesis.png') },
    status: 'final',
    source: 'seed',
  };
}

const zero = { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 };

/**
 * Two forks and a contradicted charge.
 *   trunk: a1 (standing) a2 (once) a3 (standing) a4 (once)
 *   b1 forks at a2: f1 (standing, contradicts a1) f2 (once)
 *   b2 forks at a3: g1 (standing, contradicts a3)
 */
export function fixtureWorld(): World {
  const parents: Record<string, string> = { a2: 'a1', a3: 'a2', a4: 'a3', f1: 'a2', f2: 'f1', g1: 'a3' };
  const w: World = {
    version: 1,
    slug: 'onewishdubplate',
    genesis: { panel: 'x', frame: 'world/frames/genesis.png', mode: 'silent' },
    branches: [
      { id: 'trunk', name: 'trunk', from_node: null, inherited: zero },
      { id: 'b1', name: 'fork at f1', from_node: 'a2', inherited: zero },
      { id: 'b2', name: 'fork at g1', from_node: 'a3', inherited: zero },
    ],
    nodes: [
      node('a1', 'trunk', 1, 'standing'),
      node('a2', 'trunk', 2, 'once'),
      node('a3', 'trunk', 3, 'standing'),
      node('f1', 'b1', 4, 'standing', 'a1'),
      node('g1', 'b2', 5, 'standing', 'a3'),
      node('a4', 'trunk', 6, 'once'),
      node('f2', 'b1', 7, 'once'),
    ],
  };
  for (const n of w.nodes) n.parent = parents[n.id] ?? null;
  return w;
}
