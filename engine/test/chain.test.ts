import { describe, expect, it } from "vitest";
import {
  FrameNotCurrent,
  PlanError,
  RegenCapError,
  finalRegenSeed,
  nodeStatus,
  planRender,
  recordRender,
  secondsFor,
  seedFor,
  wishFrame,
} from "../src/chain.ts";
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

  it("a final at regen 0 takes the seed of the lane's current probe, so the probe judged at Gate P previews it", () => {
    let w = render(threeWishes(), "n001", "wished", "probe");
    w = render(w, "n001", "wished", "probe", true); // re-probed at Gate P: probe regen 1
    w = render(w, "n001", "billed", "probe");
    expect(nodeOf(w, "n001").lanes.wished.probe?.seed).toBe(seedFor("n001", 1));
    expect(planRender(w, "n001", "wished", "final", false).seed).toBe(seedFor("n001", 1));
    expect(planRender(w, "n001", "billed", "final", false).seed).toBe(seedFor("n001", 0));
  });

  it("a final's regeneration draws a fresh seed, distinct from the slot's earlier ones, and the same every time", () => {
    let w = both(threeWishes(), "n001", "probe");
    w = render(w, "n001", "wished", "final");
    const first = nodeOf(w, "n001").lanes.wished.final?.seed;
    const p = planRender(w, "n001", "wished", "final", true);
    expect(p.regen).toBe(1);
    expect(p.seed).not.toBe(first);
    expect(p.seed).not.toBe(seedFor("n001", 1)); // not a probe's seed either
    expect(p.seed).toBe(finalRegenSeed("n001", 1, [first ?? -1]));
    expect(planRender(w, "n001", "wished", "final", true).seed).toBe(p.seed);
    expect(finalRegenSeed("n001", 1, [])).toBe(4002477179); // FNV-1a over "n001:final:1" (checked in Python): pinned
  });

  it("a final's regeneration seed steps past a collision with an earlier seed of the slot", () => {
    let w = both(threeWishes(), "n001", "probe");
    w = render(w, "n001", "wished", "final");
    const clash = finalRegenSeed("n001", 1, []);
    const n1 = nodeOf(w, "n001");
    const fin = n1.lanes.wished.final;
    if (!fin) throw new Error("fixture");
    w = { ...w, nodes: w.nodes.map((n) => (n.id === "n001" ? { ...n, lanes: { ...n.lanes, wished: { ...n.lanes.wished, final: { ...fin, seed: clash } } } } : n)) };
    const p = planRender(w, "n001", "wished", "final", true);
    expect(p.seed).not.toBe(clash);
    expect(p.seed).toBe(finalRegenSeed("n001", 1, [clash]));
  });

  it("D12: a final may be regenerated once per lane; a second refuses with RegenCapError. Probes stay unlimited", () => {
    let w = both(threeWishes(), "n001", "probe");
    w = render(w, "n001", "wished", "final");
    w = render(w, "n001", "wished", "final", true);
    expect(() => planRender(w, "n001", "wished", "final", true)).toThrow(RegenCapError);
    expect(() => planRender(w, "n001", "wished", "final", true)).toThrow("D12 allows one regeneration per final; a second is Aaron's call");
    for (let i = 0; i < 3; i += 1) w = render(w, "n001", "billed", "probe", true);
    expect(nodeOf(w, "n001").lanes.billed.probe?.regen).toBe(3);
  });

  it("probe seconds per lane: wished 2, billed 3 (a second or more for a price at 1 or 2 s); finals 5 on both", () => {
    expect(secondsFor("probe", "wished")).toBe(2);
    expect(secondsFor("probe", "billed")).toBe(3);
    expect(secondsFor("final", "wished")).toBe(5);
    expect(secondsFor("final", "billed")).toBe(5);
    let w = threeWishes();
    expect(planRender(w, "n001", "wished", "probe", false).seconds).toBe(2);
    expect(planRender(w, "n001", "billed", "probe", false).seconds).toBe(3);
    w = both(w, "n001", "probe");
    expect(nodeOf(w, "n001").lanes.billed.probe?.seconds).toBe(3);
    expect(planRender(w, "n001", "wished", "final", false).seconds).toBe(5);
    expect(planRender(w, "n001", "billed", "final", false).seconds).toBe(5);
  });

  it("one chain: both lanes of a child start from the parent's billed probe last frame", () => {
    const w = both(threeWishes(), "n001", "probe");
    const wished = planRender(w, "n002", "wished", "probe", false);
    const billed = planRender(w, "n002", "billed", "probe", false);
    expect(wished.frameIn).toBe("world/frames/n001-billed-probe-0-last.png");
    expect(billed.frameIn).toBe(wished.frameIn);
  });

  it("a wished probe refuses until the parent's billed probe exists, even when the parent's wished probe does", () => {
    let w = threeWishes();
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("render n001's probe on the billed lane first");
    w = render(w, "n001", "wished", "probe");
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("render n001's probe on the billed lane first");
    expect(() => planRender(w, "n002", "billed", "probe", false)).toThrow(PlanError);
    w = render(w, "n001", "billed", "probe");
    expect(planRender(w, "n002", "wished", "probe", false).frameIn).toBe("world/frames/n001-billed-probe-0-last.png");
  });

  it("the wished lane's own frame_out is recorded, but nothing chains from it", () => {
    let w = both(threeWishes(), "n001", "probe");
    expect(nodeOf(w, "n001").lanes.wished.frame_out).toBe("world/frames/n001-wished-probe-0-last.png");
    w = render(w, "n001", "wished", "probe", true); // a wished re-probe moves no child's input
    expect(planRender(w, "n002", "wished", "probe", false).frameIn).toBe("world/frames/n001-billed-probe-0-last.png");
  });

  it("round 2: both lanes' finals re-chain from the parent's billed final, never its probe or its wished final", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = render(w, "n002", "wished", "probe", true); // a re-probe is fine (Gate P)
    expect(() => planRender(w, "n002", "wished", "final", false)).toThrow("render n001's final on the billed lane first");
    w = render(w, "n001", "wished", "final");
    expect(() => planRender(w, "n002", "wished", "final", false)).toThrow("render n001's final on the billed lane first");
    expect(() => planRender(w, "n002", "billed", "final", false)).toThrow("render n001's final on the billed lane first");
    w = render(w, "n001", "billed", "final");
    expect(nodeOf(w, "n001").lanes.billed.frame_out).toBe("world/frames/n001-billed-final-0-last.png");
    for (const lane of ["wished", "billed"] as const) {
      expect(planRender(w, "n002", lane, "final", false).frameIn).toBe("world/frames/n001-billed-final-0-last.png");
    }
  });

  it("a fork's first node (its parent on another branch) chains both lanes from its from_node's billed frame", () => {
    let w = threeWishes(); // b1 opens at n002 with n003
    w = both(both(w, "n001", "probe"), "n002", "probe");
    expect(nodeOf(w, "n003").branch).toBe("b1");
    expect(nodeOf(w, "n002").branch).toBe("trunk");
    for (const lane of ["wished", "billed"] as const) {
      expect(planRender(w, "n003", lane, "probe", false).frameIn).toBe("world/frames/n002-billed-probe-0-last.png");
    }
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

  it("refuses to regenerate a billed final once a child has a final on either lane: both chained from it", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = both(w, "n001", "final");
    const wishedOnly = render(w, "n002", "wished", "final");
    expect(() => planRender(wishedOnly, "n001", "billed", "final", true)).toThrow(
      "n002 already chains a final from n001's billed lane; regenerating n001's billed final would orphan it",
    );
    const billedOnly = render(w, "n002", "billed", "final");
    expect(() => planRender(billedOnly, "n001", "billed", "final", true)).toThrow("would orphan it");
    expect(planRender(w, "n001", "billed", "final", true).regen).toBe(1); // no child final yet
  });

  it("regenerating a wished final orphans nothing, so it has no child check", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = both(both(w, "n001", "final"), "n002", "final");
    expect(planRender(w, "n001", "wished", "final", true).regen).toBe(1);
    expect(planRender(w, "n002", "wished", "final", true).regen).toBe(1);
  });
});

describe("clips remember their answer (answer_at)", () => {
  /** The node's answer stamped anew, as a rewish does. */
  function reanswer(w: WorldT, id: string, at: string): WorldT {
    return { ...w, nodes: w.nodes.map((n) => (n.id === id ? { ...n, witnessed_at: at, t_grant: at, t_price: at } : n)) };
  }

  it("recordRender stamps each clip with its node's witnessed_at", () => {
    const w = both(threeWishes(), "n001", "probe");
    const n1 = nodeOf(w, "n001");
    expect(n1.lanes.wished.probe?.answer_at).toBe(n1.witnessed_at);
    expect(n1.lanes.billed.probe?.answer_at).toBe(n1.witnessed_at);
  });

  it("a child refuses to chain from a parent's billed clip that predates its current answer; a billed re-probe clears it", () => {
    let w = both(threeWishes(), "n001", "probe");
    w = reanswer(w, "n001", "2026-11-03T09:00:00.000Z");
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("re-probe n001's billed lane first: its clip predates its current answer");
    expect(() => planRender(w, "n002", "billed", "probe", false)).toThrow(PlanError);
    expect(planRender(w, "n001", "billed", "probe", true).frameIn).toBe("world/frames/genesis.png"); // a root is never refused
    w = render(w, "n001", "wished", "probe", true);
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("predates its current answer"); // the wished lane does not count
    w = render(w, "n001", "billed", "probe", true);
    expect(planRender(w, "n002", "wished", "probe", false).frameIn).toBe("world/frames/n001-billed-probe-1-last.png");
  });

  it("a clip with no answer_at (an older world) refuses to be chained from", () => {
    const w = both(threeWishes(), "n001", "probe");
    const n1 = nodeOf(w, "n001");
    const probe = n1.lanes.billed.probe;
    if (!probe) throw new Error("fixture");
    const bare = { ...probe };
    delete bare.answer_at;
    const legacy: WorldT = {
      ...w,
      nodes: w.nodes.map((n) => (n.id === "n001" ? { ...n, lanes: { ...n.lanes, billed: { ...n.lanes.billed, probe: bare } } } : n)),
    };
    expect(() => planRender(legacy, "n002", "billed", "probe", false)).toThrow("re-probe n001's billed lane first");
  });

  it("a final refuses while the node's own lane probe predates its current answer; a re-probe of that lane clears it", () => {
    let w = both(threeWishes(), "n001", "probe");
    w = reanswer(w, "n001", "2026-11-03T09:00:00.000Z");
    expect(() => planRender(w, "n001", "billed", "final", false)).toThrow("re-probe n001's billed lane first: its probe predates its current answer");
    w = render(w, "n001", "billed", "probe", true);
    expect(planRender(w, "n001", "billed", "final", false).seed).toBe(seedFor("n001", 1));
    expect(() => planRender(w, "n001", "wished", "final", false)).toThrow("re-probe n001's wished lane first");
  });

  it("finals check the parent's billed final the same way", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = both(w, "n001", "final");
    w = reanswer(w, "n001", "2026-11-03T09:00:00.000Z");
    expect(() => planRender(w, "n002", "wished", "final", false)).toThrow("its clip predates its current answer");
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

describe("wishFrame (sub-plan B3: the frame the arbiter looks at)", () => {
  it("is the genesis frame before any wish", () => {
    expect(wishFrame({ ...threeWishes(), nodes: [] }, "trunk")).toBe("world/frames/genesis.png");
  });

  it("is the branch head's billed frame_out", () => {
    const w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    expect(wishFrame(w, "trunk")).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("follows a re-probe and a final: frame_out is the newest billed render", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = render(w, "n002", "billed", "probe", true);
    expect(wishFrame(w, "trunk")).toBe("world/frames/n002-billed-probe-1-last.png");
    w = render(both(w, "n001", "final"), "n002", "billed", "final");
    expect(wishFrame(w, "trunk")).toBe("world/frames/n002-billed-final-0-last.png");
  });

  it("a fork's first wish (made on its parent's branch) looks at the from_node's billed frame", () => {
    const w = both(both(both(threeWishes(), "n001", "probe"), "n002", "probe"), "n003", "probe");
    // b1 opened at n003 from n002; a wish on b1 now starts from n003, and n003's own wish started from n002.
    expect(wishFrame(w, "b1")).toBe("world/frames/n003-billed-probe-0-last.png");
    expect(wishFrame({ ...w, nodes: w.nodes.slice(0, 2) }, "trunk")).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("refuses a head with no billed clip, or one older than its current answer", () => {
    const w = both(threeWishes(), "n001", "probe");
    expect(() => wishFrame(w, "trunk")).toThrow("probe n002 first: the arbiter looks at its billed last frame");
    const stale = { ...w, nodes: w.nodes.map((n) => (n.id === "n001" ? { ...n, witnessed_at: "2026-11-02T11:00:00.000Z" } : n)) };
    const e = (() => {
      try {
        return wishFrame({ ...stale, nodes: stale.nodes.slice(0, 1) }, "trunk");
      } catch (x) {
        return x;
      }
    })();
    expect(e).toBeInstanceOf(FrameNotCurrent);
    expect((e as FrameNotCurrent).node).toBe("n001");
    expect((e as Error).message).toBe("probe n001 first: the arbiter looks at its billed last frame");
    // A wished-lane clip alone is not enough: only the billed lane chains.
    const wishedOnly = render(threeWishes(), "n001", "wished", "probe");
    expect(() => wishFrame({ ...wishedOnly, nodes: wishedOnly.nodes.slice(0, 1) }, "trunk")).toThrow("probe n001 first");
  });
});
