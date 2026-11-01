import { readFile, rename, writeFile } from "node:fs/promises";
import { World, ZERO_TOTALS } from "./schema.ts";
import type { Genesis } from "./schema.ts";

export const TRUNK = "trunk";

export interface Stamps {
  witnessed_at: string;
  t_grant: string;
  t_price: string;
}

export const DEFAULT_GENESIS: Genesis = {
  panel: "est-line-2",
  frame: "world/frames/genesis.png",
  mode: "readback",
};

export function newWorld(genesis: Genesis): World {
  return {
    version: 1,
    slug: "onewishdubplate",
    genesis,
    branches: [{ id: TRUNK, name: TRUNK, from_node: null, inherited: { ...ZERO_TOTALS } }],
    nodes: [],
  };
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

/** Stable bytes: keys sorted at every level, two-space indent, trailing newline. */
export function serializeWorld(world: World): string {
  return JSON.stringify(sortKeys(World.parse(world)), null, 2) + "\n";
}

export function parseWorld(text: string): World {
  return World.parse(JSON.parse(text));
}

export async function loadWorld(path: string): Promise<World> {
  return parseWorld(await readFile(path, "utf8"));
}

export async function saveWorld(path: string, world: World): Promise<void> {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, serializeWorld(world), "utf8");
  await rename(tmp, path);
}

export function nextNodeId(world: World): string {
  return `n${String(world.nodes.length + 1).padStart(3, "0")}`;
}

export function nextBranchId(world: World): string {
  return `b${world.branches.length}`;
}
