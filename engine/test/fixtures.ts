import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compileBanned } from "../src/banned.ts";
import { ArbiterOut } from "../src/schema.ts";
import type { Wish, World } from "../src/schema.ts";

export const T0 = new Date("2026-11-02T10:00:00.000Z");

/** A clock that ticks one second per read, from T0. */
export function clock(): () => Date {
  let i = 0;
  return () => new Date(T0.getTime() + 1000 * i++);
}

export function rawFixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/arbiter/${name}.json`, import.meta.url), "utf8"));
}

export function fixture(name: string): ArbiterOut {
  return ArbiterOut.parse(rawFixture(name));
}

export function wish(text: string, paid_by: string | null = null, term: string | null = null): Wish {
  return { text, paid_by, term };
}

/** Dummy banned list (no real terms) for the banned-word tests. */
export const BANNED_FIXTURE = fileURLToPath(new URL("./fixtures/banned.txt", import.meta.url));

/** The dummy list, compiled: what the CLI would pass to callArbiter. */
export const BANNED: RegExp[] = compileBanned(readFileSync(BANNED_FIXTURE, "utf8"));

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A stand-in frame: the PNG signature, then the frame's own path, so a test can tell which frame was sent. */
export function fakePng(path: string): Buffer {
  return Buffer.concat([PNG_SIGNATURE, Buffer.from(path, "utf8")]);
}

/** Writes a stand-in PNG under `cwd` for the genesis frame and every lane's frame_out in `world`. */
export function writeFakeFrames(cwd: string, world: World): void {
  const paths = new Set([world.genesis.frame]);
  for (const n of world.nodes) for (const l of [n.lanes.wished, n.lanes.billed]) if (l.frame_out !== undefined) paths.add(l.frame_out);
  for (const p of paths) {
    mkdirSync(dirname(join(cwd, p)), { recursive: true });
    writeFileSync(join(cwd, p), fakePng(p));
  }
}

/** The frame a stand-in PNG names (see fakePng), from the base64 sent to the arbiter. */
export function framePathOf(data: string): string {
  return Buffer.from(data, "base64").subarray(PNG_SIGNATURE.length).toString("utf8");
}
