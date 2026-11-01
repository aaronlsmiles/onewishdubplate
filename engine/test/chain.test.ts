import { describe, expect, it } from "vitest";
import { PlanError, nodeStatus, planRender, recordRender, seedFor } from "../src/chain.ts";
import type { Kind, LaneName } from "../src/chain.ts";
import { nodeOf } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import { World } from "../src/schema.ts";
import type { World as WorldT } from "../src/schema.ts";
import { threeWishes } from "./build.ts";

/** Render one lane slot with a made-up task and its estimate as the cost. */
function render(w: WorldT, node: string, lane: LaneName, kind: Kind, regen = false, credits?: number): WorldT {
  const plan = planRender(w, node, lane, kind, regen);
  return recordRender(w, plan, { task_id: `t-${node}-${lane}-${kind}-${plan.regen}`, credits: credits ?? plan.seconds * 12 });
}

function both(w: WorldT, node: string, kind: Kind): WorldT {
  return render(render(w, node, "wished", kind), node, "billed", kind);
}

describe("planRender", () => {
  it("plans the first node's probe from the genesis frame: 2 s Gen-4.5, regen 0, the grant's prompt on the wished lane", () => {
    const w = threeWishes();
    const p = planRender(w, "n001", "wished", "probe", false);
    expect(p).toEqual({
      node: "n001",
      lane: "wished",
      kind: "probe",
      model: "gen4.5",
      seconds: 2,
      seed: seedFor("n001", 0),
      regen: 0,
      frameIn: "world/frames/genesis.png",
      promptText: nodeOf(w, "n001").arbiter.grant.prompt,
      clip: "world/clips/n001-wished-probe-0.mp4",
      frameOut: "world/frames/n001-wished-probe-0-last.png",
    });
  });

  it("uses the price's prompt on the billed lane, and the pair shares one seed", () => {
    const w = threeWishes();
    const wished = planRender(w, "n001", "wished", "probe", false);
    const billed = planRender(w, "n001", "billed", "probe", false);
    expect(billed.promptText).toBe(nodeOf(w, "n001").arbiter.price.prompt);
    expect(billed.seed).toBe(wished.seed);
  });

  it("a final is 5 s and needs the lane's probe first", () => {
    const w = threeWishes();
    expect(() => planRender(w, "n001", "wished", "final", false)).toThrow(PlanError);
    const p = planRender(render(w, "n001", "wished", "probe"), "n001", "wished", "final", false);
    expect(p.seconds).toBe(5);
    expect(p.frameIn).toBe("world/frames/genesis.png");
    expect(p.seed).toBe(seedFor("n001", 0)); // the probe previews the final: same seed
  });

  it("round 1: a probe chains from the parent's probe last frame, lane by lane", () => {
    let w = threeWishes();
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("render n001's probe on the wished lane first");
    w = render(w, "n001", "wished", "probe");
    expect(planRender(w, "n002", "wished", "probe", false).frameIn).toBe("world/frames/n001-wished-probe-0-last.png");
    expect(() => planRender(w, "n002", "billed", "probe", false)).toThrow(PlanError);
  });

  it("round 2: a final re-chains from the parent's final last frame, never its probe", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = render(w, "n002", "wished", "probe", true); // a re-probe is fine (Gate P)
    expect(() => planRender(w, "n002", "wished", "final", false)).toThrow("render n001's final on the wished lane first");
    w = both(w, "n001", "final");
    expect(nodeOf(w, "n001").lanes.wished.frame_out).toBe("world/frames/n001-wished-final-0-last.png");
    expect(planRender(w, "n002", "wished", "final", false).frameIn).toBe("world/frames/n001-wished-final-0-last.png");
  });

  it("a fork's first node starts from its from_node's lane frames", () => {
    let w = threeWishes(); // b1 opens at n002 with n003
    w = both(both(w, "n001", "probe"), "n002", "probe");
    expect(nodeOf(w, "n003").branch).toBe("b1");
    expect(planRender(w, "n003", "billed", "probe", false).frameIn).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("a filled slot needs --regen, and an empty one refuses it", () => {
    const w = render(threeWishes(), "n001", "wished", "probe");
    expect(() => planRender(w, "n001", "wished", "probe", false)).toThrow("needs --regen and --reason");
    expect(() => planRender(w, "n001", "billed", "probe", true)).toThrow("no probe on the billed lane to regenerate");
  });

  it("a regeneration increments regen, changes the seed and the file names", () => {
    const w = render(threeWishes(), "n001", "wished", "probe");
    const p = planRender(w, "n001", "wished", "probe", true);
    expect(p.regen).toBe(1);
    expect(p.seed).toBe(seedFor("n001", 1));
    expect(p.seed).not.toBe(seedFor("n001", 0));
    expect(p.clip).toBe("world/clips/n001-wished-probe-1.mp4");
  });

  it("refuses to regenerate a final once a child has chained its own final from it", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = both(both(w, "n001", "final"), "n002", "final");
    expect(() => planRender(w, "n001", "wished", "final", true)).toThrow("n002 already chains a final from n001's wished lane");
    expect(planRender(w, "n002", "wished", "final", true).regen).toBe(1);
  });
});

describe("recordRender", () => {
  it("keeps Clip.credits cumulative per slot across regenerations (decision 15)", () => {
    let w = render(threeWishes(), "n001", "wished", "probe", false, 24);
    w = render(w, "n001", "wished", "probe", true, 24);
    const clip = nodeOf(w, "n001").lanes.wished.probe;
    expect(clip).toMatchObject({ regen: 1, credits: 48, seconds: 2, model: "gen4.5", task_id: "t-n001-wished-probe-1" });
    expect(ledger(w, "trunk").credits).toBe(48);
  });

  it("moves frame_in and frame_out with each render; a probe after the final leaves them on the final", () => {
    let w = render(threeWishes(), "n001", "wished", "probe");
    expect(nodeOf(w, "n001").lanes.wished).toMatchObject({
      frame_in: "world/frames/genesis.png",
      frame_out: "world/frames/n001-wished-probe-0-last.png",
    });
    w = render(w, "n001", "wished", "final");
    w = render(w, "n001", "wished", "probe", true);
    expect(nodeOf(w, "n001").lanes.wished.frame_out).toBe("world/frames/n001-wished-final-0-last.png");
  });

  it("status runs unrendered -> probed -> final, both lanes counting", () => {
    let w = threeWishes();
    expect(nodeOf(w, "n001").status).toBe("unrendered");
    w = render(w, "n001", "wished", "probe");
    expect(nodeOf(w, "n001").status).toBe("unrendered");
    w = render(w, "n001", "billed", "probe");
    expect(nodeOf(w, "n001").status).toBe("probed");
    w = render(w, "n001", "wished", "final");
    expect(nodeOf(w, "n001").status).toBe("probed");
    w = render(w, "n001", "billed", "final");
    expect(nodeStatus(nodeOf(w, "n001"))).toBe("final");
    expect(nodeOf(w, "n001").status).toBe("final");
  });

  it("the result still validates against World and leaves other nodes alone", () => {
    const before = threeWishes();
    const after = both(before, "n001", "probe");
    expect(() => World.parse(after)).not.toThrow();
    expect(after.nodes[1]).toBe(before.nodes[1]);
  });
});

describe("seedFor", () => {
  it("is a fixed 32-bit value per node and regeneration", () => {
    for (const [n, r] of [["n001", 0], ["n010", 3], ["n999", 99]] as const) {
      const s = seedFor(n, r);
      expect(Number.isInteger(s) && s >= 0 && s <= 4294967295).toBe(true);
      expect(seedFor(n, r)).toBe(s);
    }
    expect(seedFor("n001", 0)).not.toBe(seedFor("n002", 0));
    expect(seedFor("n001", 0)).toBe(1025600226); // FNV-1a over "n001:0": pinned, so seeds never drift
  });
});
