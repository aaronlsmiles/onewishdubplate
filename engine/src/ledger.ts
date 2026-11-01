import { branchOf, history, ownNodes } from "./graph.ts";
import type { Node, Totals, World } from "./schema.ts";

/** Credits for a node: probe and final on both lanes. Clip.credits is cumulative per slot (regenerations included). */
export function nodeCredits(node: Node): number {
  let sum = 0;
  for (const lane of [node.lanes.wished, node.lanes.billed]) {
    sum += (lane.probe?.credits ?? 0) + (lane.final?.credits ?? 0);
  }
  return sum;
}

/**
 * Pure. inherited + the branch's own wishes, standing charges and credits, plus one
 * charge-wish for every (standing charge in the branch's history, later own wish) pair.
 * Ancestors' charges tick on own wishes; their earlier ticks are already in inherited.
 */
export function ledger(world: World, branchId: string): Totals {
  const { inherited } = branchOf(world, branchId);
  const own = ownNodes(world, branchId);
  const hist = history(world, branchId);
  const ownStart = hist.length - own.length;
  let chargeWishes = 0;
  hist.forEach((n, i) => {
    if (n.arbiter.debt.kind !== "standing") return;
    chargeWishes += i < ownStart ? own.length : hist.length - 1 - i;
  });
  const standing = own.filter((n) => n.arbiter.debt.kind === "standing").length;
  const credits = own.reduce((s, n) => s + nodeCredits(n), 0);
  return {
    wishes: inherited.wishes + own.length,
    standing: inherited.standing + standing,
    charge_wishes: inherited.charge_wishes + chargeWishes,
    credits: inherited.credits + credits,
  };
}
