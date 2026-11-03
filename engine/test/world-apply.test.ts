import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, standingGrants } from "../src/apply.ts";
import { planRender, recordRender } from "../src/chain.ts";
import { nodeOf } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import { DEFAULT_GENESIS, newWorld, serializeWorld } from "../src/world-core.ts";
import { stampsAt, threeWishes } from "./build.ts";
import { fixture, wish } from "./fixtures.ts";

const golden = () => readFileSync(new URL("./fixtures/world/three-wishes.json", import.meta.url), "utf8");

describe("apply", () => {
  it("appends accretes to the trunk in order", () => {
    const w = threeWishes();
    const trunk = w.nodes.filter((n) => n.branch === "trunk");
    expect(trunk.map((n) => [n.id, n.order, n.parent])).toEqual([
      ["n001", 1, null],
      ["n002", 2, "n001"],
    ]);
    expect(trunk[0]?.lanes.wished.frame_in).toBe("world/frames/genesis.png");
    expect(trunk[0]?.status).toBe("unrendered");
  });

  it("opens a fork from the head, owing the parent's ledger at that moment", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0), source: "seed" }).world;
    w = apply(w, { branch: "trunk", wish: wish("Light the trains' lamps, for one night."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "seed" }).world;
    const owed = ledger(w, "trunk");
    const r = apply(w, { branch: "trunk", wish: wish("Let the rain stop."), arbiter: fixture("fork-rain-stops"), stamps: stampsAt(120), source: "seed" });
    expect(r.branch).toEqual({ id: "b1", name: "fork at n003", from_node: "n002", inherited: owed });
    expect(r.node).toMatchObject({ id: "n003", branch: "b1", parent: "n002", order: 3 });
    // The trunk growing later does not change what the branch owes.
    const later = apply(r.world, { branch: "trunk", wish: wish("Bring the birds back."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(180), source: "seed" }).world;
    expect(later.branches.find((b) => b.id === "b1")?.inherited).toEqual(owed);
  });

  it("is pure: the input world is not changed", () => {
    const w = threeWishes();
    const before = structuredClone(w);
    apply(w, { branch: "b1", wish: wish("Bring the birds back."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(200), source: "seed" });
    expect(w).toEqual(before);
  });

  it("sets both lanes' provisional frame_in to the parent's billed frame_out (genesis for a root), as planRender will", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0), source: "seed" }).world;
    expect(nodeOf(w, "n001").lanes).toEqual({ wished: { frame_in: "world/frames/genesis.png" }, billed: { frame_in: "world/frames/genesis.png" } });
    for (const lane of ["wished", "billed"] as const) {
      w = recordRender(w, planRender(w, "n001", lane, "probe", false), { task_id: `t-${lane}`, credits: 24 });
    }
    const r = apply(w, { branch: "trunk", wish: wish("Light the trains' lamps, for one night."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "seed" });
    const billedOut = "world/frames/n001-billed-probe-0-last.png";
    expect(r.node.lanes.wished.frame_in).toBe(billedOut);
    expect(r.node.lanes.billed.frame_in).toBe(billedOut);
    expect(planRender(r.world, "n002", "wished", "probe", false).frameIn).toBe(billedOut);
  });

  it("keeps a given id (the room's v ids), on an accrete and on a fork, and names the fork after it", () => {
    let w = newWorld(DEFAULT_GENESIS);
    const a = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0), source: "visitor", id: "v001" });
    expect(a.node).toMatchObject({ id: "v001", branch: "trunk", parent: null, order: 1, source: "visitor" });
    w = a.world;
    const f = apply(w, { branch: "trunk", wish: wish("Let the rain stop."), arbiter: fixture("fork-rain-stops"), stamps: stampsAt(60), source: "visitor", id: "v002" });
    expect(f.node).toMatchObject({ id: "v002", branch: "b1", parent: "v001", order: 2 });
    expect(f.branch.name).toBe("fork at v002");
    // Without an id, the next n-number as before.
    expect(apply(f.world, { branch: "trunk", wish: wish("x"), arbiter: fixture("accrete-lamps"), stamps: stampsAt(90), source: "seed" }).node.id).toBe("n003");
  });

  it("refuses an id the world already has", () => {
    const w = threeWishes();
    expect(() => apply(w, { branch: "trunk", wish: wish("x"), arbiter: fixture("accrete-lamps"), stamps: stampsAt(300), source: "visitor", id: "n001" })).toThrow('node "n001" already exists');
  });

  it("carries the witness stamps onto the node", () => {
    const n = threeWishes().nodes[0];
    expect(n).toMatchObject({ witnessed_at: "2026-11-02T10:00:00.000Z", t_grant: "2026-11-02T10:00:00.000Z", t_price: "2026-11-02T10:00:02.000Z" });
  });
});

describe("standingGrants", () => {
  it("lists the branch's history and drops grants a fork contradicted and termed (once) grants", () => {
    const w = threeWishes();
    // n002 (the lamps, "one night") is once: it ended with its own wish, so it never stands.
    expect(standingGrants(w, "trunk").map((g) => g.id)).toEqual(["n001"]);
    expect(standingGrants(w, "b1").map((g) => g.id)).toEqual(["n003"]);
    expect(standingGrants(w, "trunk")[0]).toEqual({
      id: "n001",
      grant: "Rain falls across the yard.",
      price: "The rain washes the grey out of the sky, and the sky thins to bare paper.",
      term: "forever",
      wish: "Let it rain.",
    });
  });
});

describe("the golden world", () => {
  it("is what apply builds from the three fixtures", () => {
    expect(serializeWorld(threeWishes())).toBe(golden());
  });
});
