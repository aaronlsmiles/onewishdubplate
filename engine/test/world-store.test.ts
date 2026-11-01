import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_GENESIS, newWorld, nextBranchId, nextNodeId, parseWorld, serializeWorld } from "../src/world-core.ts";
import { loadWorld, saveWorld } from "../src/world-store.ts";

const golden = () => readFileSync(new URL("./fixtures/world/three-wishes.json", import.meta.url), "utf8");

describe("newWorld", () => {
  it("starts with a trunk that owes nothing", () => {
    const w = newWorld(DEFAULT_GENESIS);
    expect(w.branches).toEqual([{ id: "trunk", name: "trunk", from_node: null, inherited: { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 } }]);
    expect(w.nodes).toEqual([]);
  });
});

describe("ids", () => {
  it("numbers nodes n001.. and forks b1..", () => {
    const w = parseWorld(golden());
    expect(nextNodeId(w)).toBe("n004");
    expect(nextBranchId(w)).toBe("b2");
    expect(nextNodeId(newWorld(DEFAULT_GENESIS))).toBe("n001");
  });
});

describe("world.json bytes", () => {
  it("round-trips the golden file byte-identical", () => {
    expect(serializeWorld(parseWorld(golden()))).toBe(golden());
  });

  it("writes keys sorted at every level whatever order they arrive in", () => {
    const w = parseWorld(golden());
    const shuffled = { nodes: w.nodes, branches: w.branches, genesis: w.genesis, slug: w.slug, version: w.version };
    expect(serializeWorld(shuffled)).toBe(golden());
  });

  it("saves and loads byte-identical", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-"));
    const path = join(dir, "world.json");
    await saveWorld(path, parseWorld(golden()));
    expect(readFileSync(path, "utf8")).toBe(golden());
    expect(serializeWorld(await loadWorld(path))).toBe(golden());
    expect(readdirSync(dir)).toEqual(["world.json"]); // the temp file was renamed away
  });

  it("refuses a world that breaks the contract", () => {
    const bad = JSON.parse(golden());
    bad.nodes[0].status = "half";
    expect(() => parseWorld(JSON.stringify(bad))).toThrow();
  });
});
