import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadSeeds, seedWish } from "../src/seeds.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));

describe("seeds", () => {
  it("loads the ten seeds from the repo's seeds.yaml", () => {
    const seeds = loadSeeds(SEEDS);
    expect(seeds.map((s) => s.id)).toEqual(["s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08", "s09", "s10"]);
    expect(seeds.filter((s) => s.expect === "fork").map((s) => s.id)).toEqual(["s06", "s08", "s09"]);
  });

  it("keeps role and expect out of the wish", () => {
    const [first] = loadSeeds(SEEDS);
    if (!first) throw new Error("no seeds");
    expect(seedWish(first)).toEqual({ text: "Let it rain.", paid_by: null, term: null });
  });
});
