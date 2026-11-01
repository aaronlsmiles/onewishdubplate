import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compileBanned } from "../src/banned.ts";
import { ArbiterOut } from "../src/schema.ts";
import type { Wish } from "../src/schema.ts";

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
