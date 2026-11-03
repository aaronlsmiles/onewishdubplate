import { branchOf, head, history } from "./graph.ts";
import { ledger } from "./ledger.ts";
import type { ArbiterOut, Branch, Node, Wish, World } from "./schema.ts";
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
    branch = {
      id: nextBranchId(world),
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
