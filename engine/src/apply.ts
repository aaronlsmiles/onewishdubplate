import { branchOf, head, history, nodeOf } from "./graph.ts";
import { ledger } from "./ledger.ts";
import { stripControls } from "./schema.ts";
import type { ArbiterOut, Branch, Node, Totals, Wish, World } from "./schema.ts";
import { nextBranchId, nextNodeId } from "./world-core.ts";
import type { Stamps } from "./world-core.ts";

export interface StandingGrant {
  id: string;
  grant: string;
  price: string;
  term: string;
  wish: string;
}

/**
 * Grants the branch stands on for its next wish: standing (forever) grants in its history,
 * minus any a fork in its history contradicted. A termed (once) grant ended with the wish
 * that made it, so it is never listed and can never be contradicted.
 */
export function standingGrants(world: World, branchId: string): StandingGrant[] {
  const hist = history(world, branchId);
  const voided = new Set(hist.map((n) => n.arbiter.contradicts).filter((c): c is string => c !== null));
  return hist
    .filter((n) => n.arbiter.debt.kind === "standing" && !voided.has(n.id))
    .map((n) => ({
      id: n.id,
      grant: n.arbiter.grant.text,
      price: n.arbiter.price.text,
      term: n.arbiter.fields.term,
      wish: n.wish.text,
    }));
}

export interface ApplyInput {
  branch: string;
  wish: Wish;
  arbiter: ArbiterOut;
  stamps: Stamps;
  source: "seed" | "visitor";
  visitor?: { email_hash: string };
  /** The node's id, when it is not the next n-number: the room's visitor nodes keep their v ids (sub-plan D3). */
  id?: string;
  /**
   * The id of the branch a fork opens, when it is not the next b-number: the room's visitor forks are vb1, vb2, ...
   * so a canonical branch added later (a promotion's "Room") can never renumber them (sub-plan D4b). Ignored on an accrete.
   */
  branchId?: string;
}

/**
 * Pure. Accrete: the node joins `branch`. Fork: a new branch opens from the branch's
 * head, owing the branch's ledger at this moment, and the node is its first wish.
 * Lane frame_in is provisional here; sub-plan B's chain.ts sets it at render time. Like planRender
 * (one chain, sub-plan B2), both lanes start from the parent's billed frame_out, or the genesis frame.
 */
export function apply(world: World, input: ApplyInput): { world: World; node: Node; branch: Branch } {
  const id = input.id ?? nextNodeId(world);
  // A second node with an id would make every lookup by id ambiguous.
  if (world.nodes.some((n) => n.id === id)) throw new Error(`node "${id}" already exists`);
  const parent = head(world, input.branch);
  let branch = branchOf(world, input.branch);
  let branches = world.branches;
  if (input.arbiter.verdict === "fork") {
    const branchId = input.branchId ?? nextBranchId(world);
    if (world.branches.some((b) => b.id === branchId)) throw new Error(`branch "${branchId}" already exists`);
    branch = {
      id: branchId,
      name: `fork at ${id}`,
      from_node: parent?.id ?? null,
      inherited: ledger(world, input.branch),
    };
    branches = [...world.branches, branch];
  }
  const frameIn = parent?.lanes.billed.frame_out ?? world.genesis.frame;
  const node: Node = {
    id,
    branch: branch.id,
    parent: parent?.id ?? null,
    order: world.nodes.length + 1,
    wish: input.wish,
    arbiter: input.arbiter,
    ...input.stamps,
    lanes: { wished: { frame_in: frameIn }, billed: { frame_in: frameIn } },
    status: "unrendered",
    source: input.source,
    ...(input.visitor ? { visitor: input.visitor } : {}),
  };
  return { world: { ...world, branches, nodes: [...world.nodes, node] }, node, branch };
}

/** What a branch opened at `nodeId` owes: the ledger of the history up to and including that node (not the branch's later nodes). */
export function ledgerAt(world: World, nodeId: string): Totals {
  const at = nodeOf(world, nodeId);
  const upto = new Set(history(world, at.branch).filter((n) => n.order <= at.order).map((n) => n.id));
  return ledger({ ...world, nodes: world.nodes.filter((n) => upto.has(n.id)) }, at.branch);
}

export const BRANCH_NAME_MAX = 60;

/**
 * Pure. A named branch with no wish and no contradiction, opened at `fromNode`: its id is the next b-number, and it owes
 * what a fork opened at that node would owe. Like any branch it has no nodes of its own yet, so its head is `fromNode`
 * (graph.ts) and its first wish chains from that node's billed frame. A name that exists is refused.
 */
export function addBranch(world: World, input: { name: string; from: string }): { world: World; branch: Branch } {
  const name = input.name.trim();
  if (name === "" || name.length > BRANCH_NAME_MAX || stripControls(name) !== name) {
    throw new Error(`a branch name is 1 to ${BRANCH_NAME_MAX} characters, with no control characters`);
  }
  if (world.branches.some((b) => b.name === name)) throw new Error(`a branch named "${name}" already exists`);
  const from = nodeOf(world, input.from);
  const branch: Branch = { id: nextBranchId(world), name, from_node: from.id, inherited: ledgerAt(world, from.id) };
  return { world: { ...world, branches: [...world.branches, branch] }, branch };
}
