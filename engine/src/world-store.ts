import { open, readFile, rename } from "node:fs/promises";
import { parseWorld, serializeWorld } from "./world-core.ts";
import type { World } from "./schema.ts";

export async function loadWorld(path: string): Promise<World> {
  return parseWorld(await readFile(path, "utf8"));
}

/**
 * Atomic save: write a temp file, fsync it, rename it over the target. Single writer: the CLI
 * is the only process that writes world.json, so there is no lock; the pid in the temp name
 * only keeps a crashed run's leftover from being mistaken for this one's.
 */
export async function saveWorld(path: string, world: World): Promise<void> {
  const tmp = `${path}.${process.pid}.tmp`;
  const fh = await open(tmp, "w");
  try {
    await fh.writeFile(serializeWorld(world), "utf8");
    await fh.sync();
  } finally {
    await fh.close();
  }
  await rename(tmp, path);
}
