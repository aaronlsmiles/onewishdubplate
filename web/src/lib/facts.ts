import { history, nodeOf } from '@owd/engine/graph';
import { LEDGER_RULES, ledger } from '@owd/engine/ledger';
import type { LedgerRules } from '@owd/engine/ledger';
import type { Branch, Node, Totals, World } from '@owd/engine/schema';

/** The branch the world grows from: the one with no fork point. */
export function trunkOf(world: World): Branch {
  const t = world.branches.find((b) => b.from_node === null);
  if (!t) throw new Error('the world has no trunk');
  return t;
}

/** The branch's history cut at `nodeId`, that node included. Throws when the node is not in the branch's history. */
export function historyAt(world: World, branchId: string, nodeId: string): Node[] {
  const hist = history(world, branchId);
  const i = hist.findIndex((n) => n.id === nodeId);
  if (i < 0) throw new Error(`${nodeId} is not in the history of ${branchId}`);
  return hist.slice(0, i + 1);
}

/**
 * The totals for the branch's history cut at `nodeId` (included). Pure.
 * The cut history becomes a one-branch world and goes through the engine's own `ledger()`, so the
 * rules in force (reading B) apply unchanged and none of the arithmetic is copied here.
 */
export function ledgerAt(world: World, branchId: string, nodeId: string, rules: LedgerRules = LEDGER_RULES): Totals {
  const cut = historyAt(world, branchId, nodeId);
  const solo: World = {
    ...world,
    branches: [{ id: 'cut', name: 'cut', from_node: null, inherited: { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 } }],
    nodes: cut.map((n, i) => ({ ...n, branch: 'cut', order: i + 1 })),
  };
  return ledger(solo, 'cut', rules);
}

/** What a fork's first wish opens owing: the parent branch's ledger at the fork point, computed live. Null on the trunk. */
export function opensOwing(world: World, branchId: string): Totals | null {
  const b = world.branches.find((x) => x.id === branchId);
  if (!b) throw new Error(`no branch "${branchId}"`);
  if (b.from_node === null) return null;
  return ledgerAt(world, nodeOf(world, b.from_node).branch, b.from_node);
}

export interface StandingPrice {
  /** The wish the price was taken at. */
  node: string;
  wish: string;
  price: string;
  /** The fork wish, further along this branch, whose contradiction stops the price (reading B). Null when nothing on the branch stops it. */
  stoppedAt: string | null;
}

/** A standing price on a branch's whole history, with where it sits in that history and where (if anywhere) it stops. */
export interface Charge extends StandingPrice {
  /** Index of the price's wish in the branch's history. */
  index: number;
  /** Index of the contradicting fork wish in the branch's history, or null. */
  stopIndex: number | null;
}

/**
 * Where each contradicted charge stops in a history: grant id -> index of the first fork in it that
 * contradicted it. Empty under reading A. Mirrors `ledger()`; a test holds the two together.
 */
function stops(hist: Node[], rules: LedgerRules): Map<string, number> {
  const stopAt = new Map<string, number>();
  if (rules.contradictedCharge === 'stop') {
    hist.forEach((n, i) => {
      const c = n.arbiter.contradicts;
      if (c !== null && !stopAt.has(c)) stopAt.set(c, i);
    });
  }
  return stopAt;
}

/** Every standing price on the branch's whole history, oldest first, the stopped ones included. */
export function chargesOn(world: World, branchId: string, rules: LedgerRules = LEDGER_RULES): Charge[] {
  const hist = history(world, branchId);
  const stopAt = stops(hist, rules);
  const out: Charge[] = [];
  hist.forEach((n, index) => {
    if (n.arbiter.debt.kind !== 'standing') return;
    const s = stopAt.get(n.id);
    out.push({
      node: n.id,
      wish: n.wish.text,
      price: n.arbiter.price.text,
      stoppedAt: s === undefined ? null : (hist[s]?.id ?? null),
      index,
      stopIndex: s ?? null,
    });
  });
  return out;
}

/**
 * The standing prices still billing at that wish: those taken on or before it that nothing on or
 * before it has contradicted. Its length is `ledgerAt(...).standing`. `stoppedAt` looks further along
 * the branch, so the tab can end a price's line where a later fork stops it.
 */
export function standingAt(world: World, branchId: string, nodeId: string, rules: LedgerRules = LEDGER_RULES): StandingPrice[] {
  const cutLen = historyAt(world, branchId, nodeId).length;
  return chargesOn(world, branchId, rules)
    .filter((c) => c.index < cutLen && (c.stopIndex === null || c.stopIndex >= cutLen))
    .map(({ node, wish, price, stoppedAt }) => ({ node, wish, price, stoppedAt }));
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** A count that opens a sentence: a word up to ten (capitalised), a figure above. */
export function sentenceCount(n: number): string {
  const w = WORDS[n];
  const s = w ?? String(n);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * The page's finding, every figure from `ledger(world, trunk)`:
 * "Seven wishes on the trunk: 6 prices still standing, billed 17 times."
 * The count that opens the sentence is a word up to ten; the figures after the colon stay figures.
 */
export function finding(world: World): string {
  const t = ledger(world, trunkOf(world).id);
  return `${sentenceCount(t.wishes)} ${plural(t.wishes, 'wish', 'wishes')} on the trunk: ${t.standing} ${plural(t.standing, 'price', 'prices')} still standing, billed ${t.charge_wishes} ${plural(t.charge_wishes, 'time', 'times')}.`;
}
