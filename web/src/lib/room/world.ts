// The room's world, pure: the canonical world (src/data/world.json) with every visitor wish that stands in it replayed
// on top, in seq order, through the engine's own apply(). The visitors' lane starts on the trunk at n010 and each later
// wish goes on the lane's head; a wish that contradicts forks as apply() forks, and the lane follows the new branch.
// Nothing here reads D1 or the env: the api hands in the rows (visitorFromRow) and gets the world back.
import { apply, standingGrants as engineStanding, type StandingGrant } from '@owd/engine/apply';
import { secondsFor, seedFor, RENDER_MODEL, type LaneName } from '@owd/engine/chain';
import { head } from '@owd/engine/graph';
import { ledger as engineLedger } from '@owd/engine/ledger';
import { ArbiterOut, Wish, type Clip, type Lane, type Totals, type World } from '@owd/engine/schema';
import { stamp } from '@owd/engine/witness';
import type { VisitorRow } from './db';
import { isRoomKey } from './prefix';

/** Every visitor wish starts from this node's billed final last frame (call 73), on this branch. */
export const ROOM_START = 'n010';
export const ROOM_START_BRANCH = 'trunk';
/** A visitor fork's branch id is this and its number in replay order (vb1, vb2, ...). */
export const VISITOR_BRANCH_PREFIX = 'vb';
/** Where the room's clips live on the media host, under a stage's prefix (prefix.ts). Keys carry 128 random bits, so a
 *  public URL can't be guessed. */
export const MEDIA_ORIGIN = 'https://media.studionephele.com/';
/** A room clip's public URL, or null for a key that is not directly under a room prefix (it is never shown). */
export const roomClipUrl = (key: string): string | null => (isRoomKey(key) ? MEDIA_ORIGIN + key : null);

/** One lane of a visitor wish, as the world needs it: the credits it still counts and the clip it has, if any. */
export interface VisitorLane {
  /** The lane's credits, unless they were given back (a create that made no task). A failed task keeps them. */
  credits: number;
  clipKey: string | null;
  succeeded: boolean;
}
/** A visitor row, parsed: what the world replays. */
export interface VisitorWish {
  id: string;
  seq: number;
  wish: Wish;
  arbiter: ArbiterOut;
  witnessedAt: string;
  lanes: Record<LaneName, VisitorLane>;
}

/** A stored row as the world reads it. The JSON is the server's own (wish_json, arbiter_json), parsed again with the
 *  engine's schemas, so a row that does not parse throws rather than enter the world half-read. */
export function visitorFromRow(row: VisitorRow): VisitorWish {
  const lane = (l: LaneName): VisitorLane => ({
    credits: row[`${l}_refunded_ms`] === null ? row[`${l}_credits`] : 0,
    clipKey: row[`${l}_status`] === 'succeeded' ? row[`${l}_clip_key`] : null,
    succeeded: row[`${l}_status`] === 'succeeded',
  });
  return {
    id: row.id,
    seq: row.seq,
    wish: Wish.parse(JSON.parse(row.wish_json)),
    arbiter: ArbiterOut.parse(JSON.parse(row.arbiter_json)),
    // A row in the lane was taken, and the take stamps witnessed_at; created_ms is only a backstop.
    witnessedAt: row.witnessed_at ?? new Date(row.created_ms).toISOString(),
    lanes: { wished: lane('wished'), billed: lane('billed') },
  };
}

export interface RoomWorld {
  world: World;
  /** The branch the visitors' lane is on now: where the next wish goes. */
  lane: string;
  /** The visitor nodes in seq order, with the branch each landed on. */
  visitors: { id: string; branch: string }[];
  /** Rows left out of the replay because they could not be read or applied: a bug, which must not take the room down. */
  skipped: string[];
}

/** The draft a lane counts: a probe clip carrying the lane's credits (so the engine's ledger counts them) and, once it
 *  is in R2, its key and public URL. The task id is never copied in: the room's world must have nothing to leak. */
function draft(v: VisitorWish, lane: LaneName, frameIn: string): Lane {
  const l = v.lanes[lane];
  if (l.credits === 0 && !l.succeeded) return { frame_in: frameIn };
  const url = l.clipKey ? roomClipUrl(l.clipKey) : null;
  const clip: Clip = {
    path: l.clipKey ?? '',
    ...(url ? { url } : {}),
    task_id: '',
    model: RENDER_MODEL,
    seconds: secondsFor('probe', lane),
    seed: seedFor(v.id, 0),
    credits: l.credits,
    regen: 0,
    answer_at: v.witnessedAt,
  };
  return { frame_in: frameIn, probe: clip };
}

/** The canonical world with the visitor wishes replayed, in seq order. Deterministic: the same rows give the same world. */
export function roomWorld(canonical: World, visitors: readonly VisitorWish[], unread: readonly string[] = []): RoomWorld {
  const start = head(canonical, ROOM_START_BRANCH);
  // The lane hangs off n010 on the trunk. If the trunk ever grows past it, the room needs its own branch from n010,
  // which is a decision, not something to guess here.
  if (start?.id !== ROOM_START) throw new Error(`the room starts at ${ROOM_START}, but the trunk's head is ${start?.id ?? 'none'}`);
  const frameIn = start.lanes.billed.frame_out ?? canonical.genesis.frame;
  let world = canonical;
  let lane = ROOM_START_BRANCH;
  let forks = 0;
  const placed: { id: string; branch: string }[] = [];
  const skipped = [...unread];
  for (const v of [...visitors].sort((a, b) => a.seq - b.seq)) {
    // A visitor fork is vb1, vb2, ... in replay order. The canonical world's own branch ids (b1, b2, ..., and the
    // "Room" branch a promotion adds) are counted on a different series, so a promotion can never renumber one.
    const fork = v.arbiter.verdict === 'fork';
    let r;
    try {
      r = apply(world, {
        branch: lane, wish: v.wish, arbiter: v.arbiter, stamps: stamp(v.arbiter, new Date(v.witnessedAt)), source: 'visitor', id: v.id,
        ...(fork ? { branchId: `${VISITOR_BRANCH_PREFIX}${forks + 1}` } : {}),
      });
    } catch {
      // A row apply() refuses is left out, and the lane carries on from where it was.
      skipped.push(v.id);
      continue;
    }
    if (fork) forks += 1;
    // Both drafts start from n010's frame, whatever the lane's head: apply() would chain from the parent's billed frame.
    const node = { ...r.node, lanes: { wished: draft(v, 'wished', frameIn), billed: draft(v, 'billed', frameIn) } };
    node.status = node.lanes.wished.probe || node.lanes.billed.probe ? 'probed' : 'unrendered';
    world = { ...r.world, nodes: r.world.nodes.map((n) => (n.id === node.id ? node : n)) };
    lane = r.branch.id;
    placed.push({ id: v.id, branch: r.branch.id });
  }
  return { world, lane, visitors: placed, skipped };
}

/** The room's world from stored rows. A row that does not parse is left out (named in `skipped`), as is one apply()
 *  refuses, so one bad row costs only itself. */
export function roomWorldFromRows(canonical: World, rows: readonly VisitorRow[]): RoomWorld {
  const visitors: VisitorWish[] = [];
  const unread: string[] = [];
  for (const row of rows) {
    try {
      visitors.push(visitorFromRow(row));
    } catch {
      unread.push(row.id);
    }
  }
  return roomWorld(canonical, visitors, unread);
}

/** The lane's branch: where the next visitor wish goes. */
export const laneBranch = (rw: RoomWorld): string => rw.lane;
/** The grants the lane stands on for its next wish (the engine's rule). */
export const standingGrants = (rw: RoomWorld): StandingGrant[] => engineStanding(rw.world, rw.lane);
/** The lane's ledger (the engine's rule), over its whole history: the canonical wishes up to n010, then the visitors'. */
export const ledger = (rw: RoomWorld): Totals => engineLedger(rw.world, rw.lane);
