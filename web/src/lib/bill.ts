import type { Node, Totals, World } from '@owd/engine/schema';
import clips from '../data/clips.json';
import regenNotes from '../data/regen-notes.json';
import { ledgerAt, opensOwing, standingAt } from './facts';
import type { StandingPrice } from './facts';
import { clipKey, clipUrl, finalClip, LANE_NAMES } from './media';
import type { LaneName } from './media';

export const CREDITS_LABEL = "Runway credits on this branch's clips, every take included";
/** What charge-wishes counts (the engine's `charge_wishes`: for each standing price, the later wishes it is billed at). */
export const CHARGE_LABEL = "Charge-wishes count each standing price once for every later wish it is billed at";

export { figure } from './format';

export interface BillView {
  /** The branch's ledger up to this wish, this wish included. */
  totals: Totals;
  standing: StandingPrice[];
  /** On a fork's first wish: what the fork opened owing, computed live from the parent. Otherwise null. */
  owing: Totals | null;
}

/** True when the node is the first wish of a fork's own lane. */
export function isForkFirst(world: World, node: Node): boolean {
  const b = world.branches.find((x) => x.id === node.branch);
  return !!b && b.from_node !== null && node.parent === b.from_node;
}

export function billView(world: World, node: Node): BillView {
  return {
    totals: ledgerAt(world, node.branch, node.id),
    standing: standingAt(world, node.branch, node.id),
    owing: isForkFirst(world, node) ? opensOwing(world, node.branch) : null,
  };
}

export interface Marked {
  before: string;
  hit: string;
  after: string;
}

/** The wish's words with the quoted "taken from" words picked out: the first match, ignoring case. Null when they are not in the wish. */
export function markTaken(wish: string, takenFrom: string): Marked | null {
  if (!takenFrom) return null;
  const i = wish.toLowerCase().indexOf(takenFrom.toLowerCase());
  if (i < 0) return null;
  return { before: wish.slice(0, i), hit: wish.slice(i, i + takenFrom.length), after: wish.slice(i + takenFrom.length) };
}

export interface ProvenanceRow {
  lane: LaneName;
  /** What the page calls the lane. */
  caption: string;
  seconds: number;
  seed: number;
  taskId: string;
  /** Cumulative for the slot: a regenerated clip carries every take. */
  credits: number;
  regen: number;
  reason: string | null;
  sha256: string;
  url: string;
}

export const LANE_CAPTION: Record<LaneName, string> = { wished: 'If it were free', billed: 'What it cost' };

export function provenanceRows(node: Node): ProvenanceRow[] {
  return LANE_NAMES.map((lane) => {
    const c = finalClip(node, lane);
    const key = clipKey(c.path);
    const media = clips.find((m) => m.key === key);
    if (!media) throw new Error(`${key} is not in MEDIA.md's current finals`);
    const notes = regenNotes as Record<string, string>;
    return {
      lane,
      caption: LANE_CAPTION[lane],
      seconds: c.seconds,
      seed: c.seed,
      taskId: c.task_id,
      credits: c.credits,
      regen: c.regen,
      reason: c.regen > 0 ? (notes[`${node.id}:${lane}`] ?? null) : null,
      sha256: media.sha256,
      url: clipUrl(c.path),
    };
  });
}

/** "No", or "1 regeneration: <the logged reason>". */
export function regenText(regen: number, reason: string | null): string {
  if (regen === 0) return 'No';
  const n = `${regen} ${regen === 1 ? 'regeneration' : 'regenerations'}`;
  return reason ? `${n}: ${reason}` : n;
}
