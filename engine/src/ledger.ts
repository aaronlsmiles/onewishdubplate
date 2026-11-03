import { history } from "./graph.ts";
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
 * What happens on a branch to a standing charge that a fork on that branch's ancestry contradicted.
 * "stop" (reading B, the default): it does not tick from the contradicting fork wish onward (that
 * wish included). "continue" (reading A): it keeps ticking on the branch (the branch owes the trunk).
 */
export type ContradictedCharge = "stop" | "continue";

export interface LedgerRules {
  contradictedCharge: ContradictedCharge;
}

/** The rules in force. Reading A is one switch away: { contradictedCharge: "continue" }. */
export const LEDGER_RULES: LedgerRules = { contradictedCharge: "stop" };

/**
 * Where each contradicted charge stops in a history: grant id -> index of the first fork in that
 * history that contradicted it. Under "continue" (reading A) nothing stops, so the map is empty.
 * `ledger()` and the replay page both read this one rule.
 */
export function stopIndexes(hist: Node[], rules: LedgerRules = LEDGER_RULES): Map<string, number> {
  const stopAt = new Map<string, number>();
  if (rules.contradictedCharge === "stop") {
    hist.forEach((n, i) => {
      const c = n.arbiter.contradicts;
      if (c !== null && !stopAt.has(c)) stopAt.set(c, i);
    });
  }
  return stopAt;
}

/**
 * Pure, and computed live over the branch's whole history (its ancestors up to each fork
 * point, then its own nodes). `wishes` = wishes taken; `standing` = standing charges still billing
 * (under "stop", a charge a fork in the history contradicted no longer counts; under "continue",
 * every standing charge made counts);
 * `charge_wishes` = for each standing charge, the later wishes it ticks for; `credits` = clip
 * credits, so a clip rendered on an ancestor node after the fork still counts on the branch.
 * A branch's `inherited` is the snapshot at the fork, for display only: it is never added here.
 */
export function ledger(world: World, branchId: string, rules: LedgerRules = LEDGER_RULES): Totals {
  const hist = history(world, branchId);
  const stopAt = stopIndexes(hist, rules);
  let chargeWishes = 0;
  let standing = 0;
  hist.forEach((n, i) => {
    if (n.arbiter.debt.kind !== "standing") return;
    const stopped = stopAt.get(n.id);
    if (stopped === undefined) standing += 1;
    const end = stopped ?? hist.length;
    chargeWishes += Math.max(0, end - i - 1);
  });
  return {
    wishes: hist.length,
    standing,
    charge_wishes: chargeWishes,
    credits: hist.reduce((s, n) => s + nodeCredits(n), 0),
  };
}
