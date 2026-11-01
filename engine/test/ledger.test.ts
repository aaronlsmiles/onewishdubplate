import { describe, expect, it } from "vitest";
import { LEDGER_RULES, ledger } from "../src/ledger.ts";
import type { ArbiterOut, Clip, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world-core.ts";
import { outWith, stampsAt } from "./build.ts";
import { wish } from "./fixtures.ts";

function add(w: World, branch: string, out: ArbiterOut): World {
  return apply(w, { branch, wish: wish(`wish ${w.nodes.length + 1}`), arbiter: out, stamps: stampsAt(w.nodes.length * 60), source: "seed" }).world;
}

function clip(credits: number, regen = 0): Clip {
  return { path: "world/clips/x.mp4", task_id: "t", model: "gen4.5", seconds: 5, seed: 1, credits, regen };
}

describe("ledger", () => {
  it("counts a standing charge once per later wish and not for its own", () => {
    let w = add(newWorld(DEFAULT_GENESIS), "trunk", outWith("standing"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 1, standing: 1, charge_wishes: 0, credits: 0 });
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk").charge_wishes).toBe(1);
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
  });

  it("sums every standing charge over its own later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // ticks for wishes 2 and 3
    w = add(w, "trunk", outWith("standing")); // ticks for wish 3
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 2, charge_wishes: 3, credits: 0 });
  });

  it("never ticks a once debt", () => {
    let w = newWorld(DEFAULT_GENESIS);
    for (let i = 0; i < 3; i++) w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 0, charge_wishes: 0, credits: 0 });
  });

  it("sums credits across probe, final and regen on both lanes", () => {
    const w = add(newWorld(DEFAULT_GENESIS), "trunk", outWith("once"));
    const [n] = w.nodes;
    if (!n) throw new Error("no node");
    const rendered: World = {
      ...w,
      nodes: [
        {
          ...n,
          status: "final",
          lanes: {
            wished: { ...n.lanes.wished, probe: clip(24), final: clip(120, 1) }, // final regenerated once: 60 + 60
            billed: { ...n.lanes.billed, probe: clip(24), final: clip(60) },
          },
        },
      ],
    };
    expect(ledger(rendered, "trunk").credits).toBe(228);
  });

  it("gives a fork inherited totals equal to the parent's ledger at that moment", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once")); // n002
    const owed = ledger(w, "trunk");
    expect(owed).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 0 });
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n003 opens b1
    const b1 = w.branches.find((b) => b.id === "b1");
    expect(b1?.inherited).toEqual(owed);
    // The fork wish itself is one more wish. Reading B (default): n001, which it contradicts,
    // does not tick for it. Reading A ("continue"): n001 still ticks on the branch.
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 0, charge_wishes: 1, credits: 0 });
    expect(ledger(w, "b1", { contradictedCharge: "continue" })).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
  });

  it("counts ancestors' standing charges on a branch, and not the trunk's later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n002 opens b1, inherited {1,1,0,0}
    w = add(w, "b1", outWith("once")); // n003 on b1
    const A = { contradictedCharge: "continue" } as const;
    expect(ledger(w, "b1", A)).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 0, charge_wishes: 0, credits: 0 });
    w = add(w, "trunk", outWith("once")); // n004 on the trunk
    expect(ledger(w, "b1", A)).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 0, charge_wishes: 0, credits: 0 });
    expect(ledger(w, "trunk")).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 0 });
  });

  it("ticks a branch's own standing charge for its later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("once")); // n001
    w = add(w, "trunk", outWith("standing", "fork", "n001")); // n002 opens b1
    w = add(w, "b1", outWith("once")); // n003
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 1, credits: 0 });
  });

  it("defaults to reading B: a contradicted charge stops on the branch", () => {
    expect(LEDGER_RULES).toEqual({ contradictedCharge: "stop" });
  });

  it("the reviewer's worked example: branch 3 under stop, 5 under continue; trunk 4/1/3 either way", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once")); // n002
    w = add(w, "trunk", outWith("once")); // n003
    w = add(w, "trunk", outWith("standing", "fork", "n001")); // n004 opens b1 from n003
    w = add(w, "trunk", outWith("once")); // n005
    w = add(w, "b1", outWith("once")); // n006
    const trunk = { wishes: 4, standing: 1, charge_wishes: 3, credits: 0 };
    expect(ledger(w, "trunk")).toEqual(trunk);
    expect(ledger(w, "trunk", { contradictedCharge: "continue" })).toEqual(trunk);
    expect(ledger(w, "b1").charge_wishes).toBe(3);
    expect(ledger(w, "b1", { contradictedCharge: "continue" }).charge_wishes).toBe(5);
    // standing: the charges still billing in that world. Under stop, n001 no longer bills on b1.
    expect(ledger(w, "b1").standing).toBe(1);
    expect(ledger(w, "b1", { contradictedCharge: "continue" }).standing).toBe(2);
  });

  it("nested forks: each fork stops the charge it contradicts; uncontradicted ancestors keep ticking", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("standing")); // n002
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n003 opens b1 from n002
    w = add(w, "b1", outWith("once")); // n004
    w = add(w, "b1", outWith("once", "fork", "n002")); // n005 opens b2 from n004
    w = add(w, "b2", outWith("once")); // n006
    const A = { contradictedCharge: "continue" } as const;
    // b1: n001 ticks n002 only; n002 (not contradicted on b1) ticks n003 and n004.
    expect(ledger(w, "b1")).toEqual({ wishes: 4, standing: 1, charge_wishes: 3, credits: 0 });
    expect(ledger(w, "b1", A)).toEqual({ wishes: 4, standing: 2, charge_wishes: 5, credits: 0 });
    // b2: n001 stopped at n003, n002 stopped at n005.
    expect(ledger(w, "b2")).toEqual({ wishes: 6, standing: 0, charge_wishes: 3, credits: 0 });
    expect(ledger(w, "b2", A)).toEqual({ wishes: 6, standing: 2, charge_wishes: 9, credits: 0 });
  });

  it("counts credits live over the branch's whole history, never adding the inherited snapshot", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("once")); // n001
    w = add(w, "trunk", outWith("once")); // n002
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n003 opens b1 from n002
    w = add(w, "trunk", outWith("once")); // n004, after the fork point
    const render = (world: World, id: string, credits: number): World => ({
      ...world,
      nodes: world.nodes.map((n) =>
        n.id === id ? { ...n, status: "probed", lanes: { ...n.lanes, wished: { ...n.lanes.wished, probe: clip(credits) } } } : n,
      ),
    });
    w = render(w, "n001", 24); // before the fork point, rendered after the fork was made
    expect(ledger(w, "trunk").credits).toBe(24);
    expect(ledger(w, "b1").credits).toBe(24);
    w = render(w, "n004", 10); // trunk only
    expect(ledger(w, "trunk").credits).toBe(34);
    expect(ledger(w, "b1").credits).toBe(24);
    w = render(w, "n003", 5); // the branch's own node
    expect(ledger(w, "b1").credits).toBe(29);
    expect(w.branches.find((b) => b.id === "b1")?.inherited.credits).toBe(0); // the snapshot stays as it was
  });
});
