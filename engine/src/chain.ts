/**
 * Plans the next render for a node and a lane, and records a finished one. Pure (no node:*, no
 * process). One real chain, and a promise each wish (sub-plan B2, Aaron's Gate P option 3): both
 * lanes of a node start from the parent's *billed* frame, so left and right share a first frame
 * and the price reads as the difference. The wished lane shows the grant alone (the promise); the
 * billed lane shows the same grant and then the price, and only the billed lane chains on.
 * - round 1 (probes): both lanes' probes start from the parent's billed frame_out, which is the
 *   parent's billed probe last frame (the parent has no final yet);
 * - round 2 (finals): both lanes' finals start from the parent's billed final last frame, so the
 *   finals re-chain on billed finals as each one lands. A lane's frame_out is its final's last
 *   frame once it has a final, else its probe's.
 * The wished lane's own frame_out is still recorded (the page shows it), but nothing chains from
 * it. A fork's first node has its from_node as parent (apply.ts), so a branch starts from the fork
 * point's billed frame. The first node's lanes both start from the genesis frame. D10: at_seconds
 * is playback only; it never reaches Runway.
 */
import { head, nodeOf } from "./graph.ts";
import type { Clip, Lane, Node, World } from "./schema.ts";
import type { VideoModel } from "./runway.ts";

export type LaneName = "wished" | "billed";
export type Kind = "probe" | "final";
export const LANES: readonly LaneName[] = ["wished", "billed"];

/**
 * Clip lengths, all Gen-4.5 (D12; P20's finding keeps Gen-4 Turbo for room drafts only). A probe is
 * 2 s on the wished lane and 3 s on the billed lane, so a price timed at 1 or 2 s has at least a
 * second of the probe left to show in, if the model keeps the prompt's timing (sub-plan B2): 60
 * credits a node. A final is 5 s on both lanes: 120 credits a node.
 */
const LANE_SECONDS: Record<Kind, Record<LaneName, number>> = {
  probe: { wished: 2, billed: 3 },
  final: { wished: 5, billed: 5 },
};

export function secondsFor(kind: Kind, lane: LaneName): number {
  return LANE_SECONDS[kind][lane];
}

export const RENDER_MODEL: VideoModel = "gen4.5";

/** The next render cannot be planned as asked. The CLI exits 2. */
export class PlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanError";
  }
}

/** The node a wish starts from has no current billed clip to look at (sub-plan B3). The CLI exits 2. */
export class FrameNotCurrent extends PlanError {
  readonly node: string;
  constructor(node: string) {
    super(`probe ${node} first: the arbiter looks at its billed last frame`);
    this.name = "FrameNotCurrent";
    this.node = node;
  }
}

/** The slot already holds a clip and --regen was not given. `lane` lets the CLI point at the other lane. */
export class SlotFilledError extends PlanError {
  readonly lane: LaneName;
  constructor(message: string, lane: LaneName) {
    super(message);
    this.name = "SlotFilledError";
    this.lane = lane;
  }
}

/** D12: one regeneration per final. A request for a second is refused; the CLI exits 3. */
export class RegenCapError extends Error {
  constructor() {
    super("D12 allows one regeneration per final; a second is Aaron's call");
    this.name = "RegenCapError";
  }
}

/** The most regenerations a final may have (D12). Probes have no cap (Gate P re-probes). */
export const FINAL_REGEN_MAX = 1;

/** FNV-1a 32-bit over a string: inside Runway's seed range 0..4294967295. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * A probe's seed: FNV-1a over "<node>:<regen>", shared by the wished and billed pair. A final at
 * regen 0 takes its lane's current probe seed instead (planRender), so the probe previews it.
 */
export function seedFor(nodeId: string, regen: number): number {
  return fnv1a(`${nodeId}:${regen}`);
}

/**
 * A final's regeneration seed: FNV-1a over "<node>:final:<regen>", stepping to
 * "<node>:final:<regen>:<k>" (k = 1, 2, ...) until it differs from every seed in `avoid` (the
 * slot's earlier seeds). Fixed for a given world, so a plan made twice sends the same seed.
 */
export function finalRegenSeed(nodeId: string, regen: number, avoid: readonly number[]): number {
  for (let k = 0; ; k += 1) {
    const s = fnv1a(`${nodeId}:final:${regen}${k === 0 ? "" : `:${k}`}`);
    if (!avoid.includes(s)) return s;
  }
}

export function clipPath(nodeId: string, lane: LaneName, kind: Kind, regen: number): string {
  return `world/clips/${nodeId}-${lane}-${kind}-${regen}.mp4`;
}

export function lastFramePath(nodeId: string, lane: LaneName, kind: Kind, regen: number): string {
  return `world/frames/${nodeId}-${lane}-${kind}-${regen}-last.png`;
}

export interface RenderPlan {
  node: string;
  lane: LaneName;
  kind: Kind;
  model: VideoModel;
  seconds: number;
  seed: number;
  regen: number;
  /** The frame this render starts from (repo-relative). */
  frameIn: string;
  /** wished: the grant's prompt; billed: the price's. */
  promptText: string;
  /** Where the clip and its last frame go (repo-relative). */
  clip: string;
  frameOut: string;
}

/**
 * The frame a node's next render starts from, the same for both lanes (one chain): the genesis
 * frame for a root, else the parent's billed lane. A PlanError names what to render first,
 * including a parent whose billed clip was rendered from an older answer than the parent's
 * current one (after a rewish, or from a world older than answer_at): chaining from it would
 * spend credits on a frame the answers no longer describe.
 */
function frameIn(world: World, node: Node, kind: Kind): string {
  if (node.parent === null) return world.genesis.frame;
  const parent = nodeOf(world, node.parent);
  const billed = parent.lanes.billed;
  if (kind === "final" && !billed.final) {
    throw new PlanError(
      `render ${parent.id}'s final on the billed lane first: both of ${node.id}'s finals chain from its parent's billed final`,
    );
  }
  if (billed.frame_out === undefined) {
    throw new PlanError(
      `render ${parent.id}'s probe on the billed lane first: both of ${node.id}'s lanes chain from its billed last frame`,
    );
  }
  // A final needs the billed final (checked above), which is then the clip currentBilledFrame reads.
  const frame = currentBilledFrame(parent);
  if (frame === undefined) {
    throw new PlanError(`re-probe ${parent.id}'s billed lane first: its clip predates its current answer`);
  }
  return frame;
}

/**
 * A node's billed last frame, if the clip it came from shows the node's current answer: frame_out
 * follows the final once there is one, else the probe, and that clip's answer_at must be the node's
 * witnessed_at. Undefined when there is no billed frame or its clip is older. Shared by frameIn (what
 * a child renders from) and wishFrame (what the arbiter is shown).
 */
export function currentBilledFrame(node: Node): string | undefined {
  const billed = node.lanes.billed;
  const clip = billed.final ?? billed.probe;
  return billed.frame_out !== undefined && clip?.answer_at === node.witnessed_at ? billed.frame_out : undefined;
}

/**
 * The frame a wish on `branch` starts from, which the arbiter is shown (sub-plan B3): the branch
 * head's billed frame_out, or the genesis frame before any wish. A fork's first wish is made on
 * its parent's branch, whose head is the fork's from_node. As in frameIn, the head's billed clip
 * (its final once it has one, else its probe) must show its current answer; FrameNotCurrent if not.
 */
export function wishFrame(world: World, branch: string): string {
  const h = head(world, branch);
  if (h === null) return world.genesis.frame;
  const frame = currentBilledFrame(h);
  if (frame === undefined) throw new FrameNotCurrent(h.id);
  return frame;
}

/**
 * Plan one lane's next clip. A filled slot needs `regen` (which increments its count); an empty
 * slot refuses it. A final needs the lane's probe first (D12) and may be regenerated once
 * (RegenCapError past that). A billed final's regeneration is also refused once a child has a
 * final on either lane, since both chained from it and would be orphaned; a wished final orphans
 * nothing. Probes are previews: unlimited, and a probe may be regenerated after its children's
 * probes (Gate P re-probes).
 * Seeds: a probe takes seedFor(node, regen); a final at regen 0 takes the lane's current probe
 * seed; a final's regeneration takes finalRegenSeed, distinct from the slot's earlier seeds.
 */
export function planRender(world: World, nodeId: string, lane: LaneName, kind: Kind, regen: boolean): RenderPlan {
  const node = nodeOf(world, nodeId);
  const slot = node.lanes[lane][kind];
  if (slot && !regen) {
    throw new SlotFilledError(`${nodeId} already has a ${kind} on the ${lane} lane; a new one needs --regen and --reason`, lane);
  }
  if (!slot && regen) {
    throw new PlanError(`${nodeId} has no ${kind} on the ${lane} lane to regenerate`);
  }
  // A promoted visitor wish was previewed by the visitor's own room drafts (engine witness, sub-plan D4b), so its
  // finals need no probe: D12's probe-first rule is for the seed wishes, whose probes Aaron judges at Gate P.
  const previewed = node.source === "visitor";
  if (kind === "final" && !previewed && !node.lanes[lane].probe) {
    throw new PlanError(`${nodeId} needs its probe on the ${lane} lane before its final (D12)`);
  }
  // The final takes its probe's seed and previews it: a probe from an older answer previews the wrong prompt.
  if (kind === "final" && !previewed && node.lanes[lane].probe?.answer_at !== node.witnessed_at) {
    throw new PlanError(`re-probe ${nodeId}'s ${lane} lane first: its probe predates its current answer`);
  }
  if (regen && kind === "final" && slot && slot.regen >= FINAL_REGEN_MAX) {
    throw new RegenCapError();
  }
  if (regen && kind === "final" && lane === "billed") {
    const child = world.nodes.find((n) => n.parent === nodeId && LANES.some((l) => n.lanes[l].final !== undefined));
    if (child) {
      throw new PlanError(
        `${child.id} already chains a final from ${nodeId}'s billed lane; regenerating ${nodeId}'s billed final would orphan it`,
      );
    }
  }
  const n = slot ? slot.regen + 1 : 0;
  const probe = node.lanes[lane].probe;
  let seed: number;
  if (kind === "probe") seed = seedFor(nodeId, n);
  else if (!slot) seed = probe?.seed ?? seedFor(nodeId, 0);
  else seed = finalRegenSeed(nodeId, n, probe ? [slot.seed, probe.seed] : [slot.seed]);
  const promptText = lane === "wished" ? node.arbiter.grant.prompt : node.arbiter.price.prompt;
  return {
    node: nodeId,
    lane,
    kind,
    model: RENDER_MODEL,
    seconds: secondsFor(kind, lane),
    seed,
    regen: n,
    frameIn: frameIn(world, node, kind),
    promptText,
    clip: clipPath(nodeId, lane, kind, n),
    frameOut: lastFramePath(nodeId, lane, kind, n),
  };
}

/** unrendered -> probed (both lanes have a probe or a final) -> final (both lanes have a final). */
export function nodeStatus(node: Node): Node["status"] {
  const { wished, billed } = node.lanes;
  if (wished.final && billed.final) return "final";
  if ((wished.probe || wished.final) && (billed.probe || billed.final)) return "probed";
  return "unrendered";
}

export interface Rendered {
  task_id: string;
  /** cost.credits from the task; the estimate when Runway gave none. */
  credits: number;
}

/**
 * Pure. Puts the clip in its slot (credits cumulative per slot: the slot's earlier credits plus
 * this call's, sub-plan A decision 15), and recomputes the status. frame_in and frame_out follow the
 * lane's newest render, except that a probe made after the lane's final leaves both on the final.
 */
export function recordRender(world: World, plan: RenderPlan, done: Rendered): World {
  const nodes = world.nodes.map((n) => {
    if (n.id !== plan.node) return n;
    const lane = n.lanes[plan.lane];
    const clip: Clip = {
      path: plan.clip,
      task_id: done.task_id,
      model: plan.model,
      seconds: plan.seconds,
      seed: plan.seed,
      credits: (lane[plan.kind]?.credits ?? 0) + done.credits,
      regen: plan.regen,
      answer_at: n.witnessed_at,
    };
    const keepsFinal = plan.kind === "probe" && lane.final !== undefined;
    const next: Lane = {
      ...lane,
      frame_in: keepsFinal ? lane.frame_in : plan.frameIn,
      [plan.kind]: clip,
      frame_out: keepsFinal && lane.frame_out !== undefined ? lane.frame_out : plan.frameOut,
    };
    const updated: Node = { ...n, lanes: { ...n.lanes, [plan.lane]: next } };
    return { ...updated, status: nodeStatus(updated) };
  });
  return { ...world, nodes };
}
