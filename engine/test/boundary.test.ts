import { existsSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The modules a Cloudflare Worker will import. They (and everything they import from src/)
// must not import node:* (or a bare builtin) and must not touch `process`.
const WORKER_BOUND = ["schema", "ledger", "apply", "arbiter", "laws", "banned", "world-core", "runway", "chain", "graph", "request", "witness"];
const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const BUILTINS = new Set(builtinModules);

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function specifiers(code: string): string[] {
  const out: string[] = [];
  const rx = /\b(?:import|export)\b[^"';]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(?\s*["']([^"']+)["']/g;
  for (const m of code.matchAll(rx)) out.push((m[1] ?? m[2]) as string);
  return out;
}

function walk(): Map<string, string[]> {
  const problems = new Map<string, string[]>();
  const seen = new Set<string>();
  const queue = WORKER_BOUND.map((m) => resolve(SRC, `${m}.ts`));
  while (queue.length) {
    const file = queue.shift() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    expect(existsSync(file), `${file} exists`).toBe(true);
    const code = stripComments(readFileSync(file, "utf8"));
    const bad: string[] = [];
    for (const spec of specifiers(code)) {
      if (spec.startsWith("node:") || BUILTINS.has(spec)) bad.push(`imports ${spec}`);
      else if (spec.startsWith(".")) queue.push(resolve(dirname(file), spec));
    }
    if (/\bprocess\b/.test(code)) bad.push("references process");
    if (bad.length) problems.set(file.slice(SRC.length), bad);
  }
  return problems;
}

describe("the Worker boundary", () => {
  it("Worker-bound modules import no node:* and never touch process", () => {
    expect(Object.fromEntries(walk())).toEqual({});
  });

  it("the walker does catch both (self-check on the node-side modules)", () => {
    for (const file of ["banned-node.ts", "laws-node.ts", "world-store.ts"]) {
      const code = stripComments(readFileSync(resolve(SRC, file), "utf8"));
      expect(specifiers(code).some((s) => s.startsWith("node:")), file).toBe(true);
    }
    expect(/\bprocess\b/.test(stripComments(readFileSync(resolve(SRC, "banned-node.ts"), "utf8")))).toBe(true);
  });
});
