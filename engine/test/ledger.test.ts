import { describe, expect, it } from "vitest";
import { ledger } from "../src/ledger.ts";
import type { ArbiterOut, Clip, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world.ts";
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
    // The fork wish itself: one more wish, and n001 still stands on the branch and ticks for it.
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
  });

  it("counts ancestors' standing charges on a branch, and not the trunk's later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n002 opens b1, inherited {1,1,0,0}
    w = add(w, "b1", outWith("once")); // n003 on b1
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    w = add(w, "trunk", outWith("once")); // n004 on the trunk
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    expect(ledger(w, "trunk")).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 0 });
  });

  it("ticks a branch's own standing charge for its later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("once")); // n001
    w = add(w, "trunk", outWith("standing", "fork", "n001")); // n002 opens b1
    w = add(w, "b1", outWith("once")); // n003
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 1, credits: 0 });
  });
});
