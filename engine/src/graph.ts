import type { Branch, Node, World } from "./schema.ts";

export function branchOf(world: World, id: string): Branch {
  const b = world.branches.find((x) => x.id === id);
  if (!b) throw new Error(`no branch "${id}"`);
  return b;
}

export function nodeOf(world: World, id: string): Node {
  const n = world.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`no node "${id}"`);
  return n;
}

/** The branch's own nodes, in the order the wishes took. */
export function ownNodes(world: World, branchId: string): Node[] {
  return world.nodes.filter((n) => n.branch === branchId).sort((a, b) => a.order - b.order);
}

/** Every node the branch stands on: its ancestors up to from_node, then its own. */
export function history(world: World, branchId: string): Node[] {
  const b = branchOf(world, branchId);
  if (b.from_node === null) return ownNodes(world, branchId);
  const from = nodeOf(world, b.from_node);
  const prefix = history(world, from.branch).filter((n) => n.order <= from.order);
  return [...prefix, ...ownNodes(world, branchId)];
}

export function head(world: World, branchId: string): Node | null {
  const h = history(world, branchId);
  return h[h.length - 1] ?? null;
}
