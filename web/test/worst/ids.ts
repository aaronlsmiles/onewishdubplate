// The worst-case world's own wishes and forks, by role (test/worst/world.ts). Pure, with no `?raw` import, so the e2e spec
// (e2e-worst/) can name them from the real world.json too.
import type { World } from '@owd/engine/schema';

/** Trunk wishes stay, clock, signal and last (in that order, after n010); a fork wish at stay (birds) and one at clock (longFork). */
export interface WorstIds {
  stay: string;
  birds: string;
  clock: string;
  longFork: string;
  signal: string;
  last: string;
  /** The forks opened at stay and at clock. */
  forkAtStay: string;
  forkAtClock: string;
}

/** Numbered after the real world's, as the engine numbers them (world-core's nextNodeId, nextBranchId), in the order the
 *  worst world adds them: a wish promoted into the real world moves them on, and never collides with one of them. */
export function worstIdsAfter(real: Pick<World, 'nodes' | 'branches'>): WorstIds {
  const n = (k: number) => `n${String(real.nodes.length + k).padStart(3, '0')}`;
  const b = (k: number) => `b${real.branches.length + k}`;
  return { stay: n(1), birds: n(2), clock: n(3), longFork: n(4), signal: n(5), last: n(6), forkAtStay: b(0), forkAtClock: b(1) };
}
