import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArbiterParams } from "../src/arbiter.ts";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { planRender, recordRender } from "../src/chain.ts";
import type { Kind, LaneName } from "../src/chain.ts";
import { main } from "../src/cli.ts";
import { GENESIS_FRAME_LINE } from "../src/laws.ts";
import type { CliDeps } from "../src/cli.ts";
import { nodeOf } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import type { ArbiterOut, Node, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld, parseWorld, serializeWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { fakeClient, textResponse, userImage, userText } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { BANNED, clock, fixture, framePathOf, writeFakeFrames } from "./fixtures.ts";
import { stampsAt, threeWishes } from "./build.ts";

function render(w: World, node: string, lane: LaneName, kind: Kind, regen = false): World {
  const plan = planRender(w, node, lane, kind, regen);
  return recordRender(w, plan, { task_id: `t-${node}-${lane}`, credits: plan.seconds * 12 });
}

/** The three-wish world with both probes rendered on each node given (paid clips that rewish must keep). */
function probedWorld(ids: string[] = ["n001", "n002"]): World {
  let w = threeWishes();
  for (const n of ids) for (const l of ["wished", "billed"] as const) w = render(w, n, l, "probe");
  return w;
}

/** A fixture answer marked as new, so a replaced answer can be told from the old one. */
function fresh(name: string, over: Partial<ArbiterOut> = {}): ArbiterOut {
  const base = fixture(name);
  return { ...base, reasoning: `rewished: ${base.reasoning}`, ...over };
}

const ANSWERS = { n001: "accrete-rain", n002: "accrete-lamps", n003: "fork-rain-stops" } as const;

function clientFor(nodes: Array<keyof typeof ANSWERS>, over: Partial<Record<keyof typeof ANSWERS, Partial<ArbiterOut>>> = {}): FakeClient {
  return fakeClient(nodes.map((n) => textResponse(fresh(ANSWERS[n], over[n]))));
}

async function setup(client: FakeClient, world: World = probedWorld(), over: Partial<CliDeps> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-rewish-"));
  mkdirSync(join(cwd, "world"));
  const worldPath = join(cwd, "world/world.json");
  await saveWorld(worldPath, world);
  writeFakeFrames(cwd, world); // the frames each wish shows the arbiter (sub-plan B3)
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {
      throw new Error("rewish never asks at the terminal");
    },
    loadBanned: () => BANNED,
    interactive: false,
    runway: () => {
      throw new Error("rewish makes no Runway call");
    },
    download: async () => {
      throw new Error("no download");
    },
    ...over,
  };
  const bytes = () => readFileSync(worldPath, "utf8");
  const read = () => parseWorld(bytes());
  return { cwd, out, err, deps, client, read, bytes, before: bytes(), old: world };
}

const RUN = ["rewish", "--from", "n001", "--witness", "readback"];

/** A valid answer whose price is taken from `taken` (words of the wish). */
function answer(taken: string, kind: "standing" | "once", grant: string, price: string, verdict: "accrete" | "fork" = "accrete", contradicts: string | null = null): ArbiterOut {
  const base = fixture("accrete-rain");
  return {
    ...base,
    fields: { paid_by: "nearest", term: kind === "standing" ? "forever" : "one night" },
    verdict,
    contradicts,
    grant: { ...base.grant, text: grant },
    price: { ...base.price, text: price, taken_from: taken },
    debt: { kind },
  };
}

/**
 * Shaped like the real world: a once grant (n003), a fork (n005 from n004), an accrete after it
 * (n006), two forks from one parent (n007 and n008 from n006) and an accrete after those (n009).
 * Every wish is made on the trunk, as seeds run made them. Every node has its probes.
 */
function realShaped(): World {
  const wishes: Array<[string, ArbiterOut]> = [
    ["Let it rain.", fixture("accrete-rain")],
    ["Bring the birds back.", answer("the birds", "standing", "The birds come back to the wires.", "The wires sag under the birds.")],
    ["Light the trains' lamps, for one night.", fixture("accrete-lamps")],
    ["Ring the station bell.", answer("the station bell", "standing", "The station bell rings.", "The bell's rope frays.")],
    ["Let the rain stop.", fixture("fork-rain-stops")],
    ["Paint the trains red.", answer("the trains", "standing", "The trains turn red.", "The track rusts red.")],
    ["Send the birds away.", answer("the birds", "standing", "The birds fly off.", "The wires hum alone.", "fork", "n002")],
    ["Let the rain stop.", fixture("fork-rain-stops")],
    ["Wake the wires.", answer("the wires", "standing", "The wires hum awake.", "The poles lean.")],
  ];
  let w = newWorld(DEFAULT_GENESIS);
  wishes.forEach(([text, a], i) => {
    w = apply(w, { branch: "trunk", wish: { text, paid_by: null, term: null }, arbiter: a, stamps: stampsAt(60 * i, a.price.at_seconds), source: "seed" }).world;
  });
  for (const n of w.nodes) for (const l of ["wished", "billed"] as const) w = render(w, n.id, l, "probe");
  return w;
}

/** Replies with each node's old answer from `from` on, marked as new. */
function replayClient(w: World, from: string, over: Record<string, Partial<ArbiterOut>> = {}): FakeClient {
  const i = w.nodes.findIndex((n) => n.id === from);
  return fakeClient(w.nodes.slice(i).map((n) => textResponse({ ...n.arbiter, reasoning: `rewished: ${n.arbiter.reasoning}`, ...over[n.id] })));
}

/**
 * Asks every node again, a run at a time from the first node not yet asked, re-probing both lanes of
 * each node a run asked before the next run (one chain, sub-plan B3: a node's start frame is its
 * parent's billed clip of the current answer). Needs a client whose answers mark "rewished: ".
 * Returns each run's starting node and exit code.
 */
async function stepThrough(t: Awaited<ReturnType<typeof setup>>, flag: "--from" | "--only"): Promise<Array<[string, number]>> {
  const runs: Array<[string, number]> = [];
  const asked = (n: Node) => n.arbiter.reasoning.startsWith("rewished: ");
  for (let next = t.read().nodes.find((n) => !asked(n)); next; next = t.read().nodes.find((n) => !asked(n))) {
    runs.push([next.id, await main(["rewish", flag, next.id, "--witness", "readback", "--yes"], t.deps)]);
    let w = t.read();
    const stale = w.nodes.filter((n) => asked(n) && n.lanes.billed.probe?.answer_at !== n.witnessed_at);
    if (stale.length === 0) break; // nothing was asked: stop rather than loop
    for (const n of stale) for (const l of ["wished", "billed"] as const) w = render(w, n.id, l, "probe", true);
    await saveWorld(join(t.cwd, "world/world.json"), w);
    writeFakeFrames(t.cwd, w);
  }
  return runs;
}

describe("engine rewish: guards", () => {
  it("prints the cost line first and refuses without --yes (exit 3): no call, nothing written", async () => {
    const t = await setup(clientFor([]));
    expect(await main(RUN, t.deps)).toBe(3);
    expect(t.out[0]).toContain("rewish: up to 3 arbiter calls (claude-opus-5-5)");
    expect(t.out[0]).toContain("worst case 6 calls");
    expect(t.out[0]).toContain("No Runway call");
    expect(t.err.at(-1)).toBe("Refusing without --yes.");
    expect(t.client.calls).toHaveLength(0);
    expect(t.bytes()).toBe(t.before);
    expect(existsSync(join(t.cwd, "runs"))).toBe(false);
  });

  it("counts only --from and the nodes after it", async () => {
    const t = await setup(clientFor([]));
    expect(await main(["rewish", "--from", "n003", "--witness", "readback"], t.deps)).toBe(3);
    expect(t.out[0]).toContain("rewish: up to 1 arbiter calls");
  });

  it("an unknown --from exits 2; --from and --witness readback|silent are required", async () => {
    const t = await setup(clientFor([]));
    expect(await main(["rewish", "--from", "n404", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe('no node "n404"');
    expect(await main(["rewish", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(await main(["rewish", "--from", "n001", "--yes"], t.deps)).toBe(2);
    expect(await main(["rewish", "--from", "n001", "--witness", "both", "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(0);
    expect(t.bytes()).toBe(t.before);
  });

  it("needs the banned list (exit 3 when OWD_BANNED_FILE is unset), before the --yes check", async () => {
    for (const argv of [RUN, [...RUN, "--yes"]]) {
      const t = await setup(clientFor([]), probedWorld(), { loadBanned: () => loadBannedFromEnv({}) });
      expect(await main(argv, t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("OWD_BANNED_FILE is not set");
      expect(t.err.join("\n")).not.toContain("Refusing without --yes.");
      expect(t.client.calls).toHaveLength(0);
    }
  });
});

describe("engine rewish: more guards (fix round 2)", () => {
  it("a real run's --witness must be the world's mode (exit 2, naming both); --dry may differ", async () => {
    const t = await setup(clientFor(["n003"]));
    expect(await main(["rewish", "--from", "n003", "--witness", "silent", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("--witness silent");
    expect(t.err.at(-1)).toContain("readback");
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
    expect(await main(["rewish", "--from", "n003", "--witness", "silent", "--dry", "--yes"], t.deps)).toBe(0);
    expect(t.bytes()).toBe(t.before);
  });

  it("refuses (exit 3) when a node from --from on has a final, before the cost line or any call", async () => {
    let w = probedWorld();
    w = render(render(w, "n001", "billed", "final"), "n002", "wished", "final");
    const t = await setup(clientFor(["n003"]), w);
    for (const from of ["n001", "n002"]) {
      expect(await main(["rewish", "--from", from, "--witness", "readback", "--yes"], t.deps)).toBe(3);
      expect(t.err.at(-1)).toContain(`${from} has a final`);
    }
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
    expect(t.bytes()).toBe(t.before);
    expect(await main(["rewish", "--from", "n003", "--witness", "readback", "--yes"], t.deps)).toBe(0); // after it: allowed
  });

  it("keeps R7: a world.json changed during the run (a render or --adopt) stops it (exit 1), and the change stands", async () => {
    const t = await setup(clientFor([]));
    const worldPath = join(t.cwd, "world/world.json");
    const inner = clientFor(["n001"]);
    let changed = "";
    t.deps.client = () => ({
      calls: inner.calls,
      create: async (p) => {
        const w = parseWorld(readFileSync(worldPath, "utf8"));
        writeFileSync(worldPath, serializeWorld(render(w, "n003", "wished", "probe")));
        changed = readFileSync(worldPath, "utf8");
        return inner.create(p);
      },
    });
    expect(await main([...RUN, "--yes"], t.deps)).toBe(1);
    expect(t.bytes()).toBe(changed);
    const msg = t.err.join("\n");
    expect(msg).toContain("world.json changed while rewish ran");
    expect(msg).toContain("Nothing was saved for n001 or after it.");
    expect(msg).toContain("--from n001");
  });

  it("an error outside the arbiter call names the node it stopped at", async () => {
    const t = await setup(clientFor(["n001", "n002", "n003"]));
    chmodSync(join(t.cwd, "world"), 0o555); // the save cannot write its temp file
    try {
      expect(await main([...RUN, "--yes"], t.deps)).toBe(1);
    } finally {
      chmodSync(join(t.cwd, "world"), 0o755);
    }
    expect(t.err.join("\n")).toContain("rewish stopped at n001");
    expect(t.bytes()).toBe(t.before);
  });
});

describe("engine rewish: a world shaped like the real one", () => {
  // One chain (sub-plan B3): a run asks --from, then stops (exit 2) at the next node, whose parent's
  // billed clip now predates its new answer; from the last node it finishes.
  for (const [from, code] of [["n001", 2], ["n009", 0]] as const) {
    it(`replays from ${from}: branches byte-equal, other nodes byte-equal, forks before --from rebuilt`, async () => {
      const w = realShaped();
      expect(w.branches.map((b) => [b.id, b.from_node])).toEqual([["trunk", null], ["b1", "n004"], ["b2", "n006"], ["b3", "n006"]]);
      const t = await setup(replayClient(w, from), w);
      expect(await main(["rewish", "--from", from, "--witness", "readback", "--yes"], t.deps)).toBe(code);
      expect(t.client.calls).toHaveLength(1);
      const now = t.read();
      expect(JSON.stringify(now.branches)).toBe(JSON.stringify(parseWorld(t.before).branches));
      const before = parseWorld(t.before);
      for (const n of before.nodes.filter((x) => x.id !== from)) expect(JSON.stringify(nodeOf(now, n.id))).toBe(JSON.stringify(n));
      const m = nodeOf(now, from);
      const n = nodeOf(before, from);
      expect([m.branch, m.parent, m.lanes]).toEqual([n.branch, n.parent, n.lanes]);
      expect(m.arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    });
  }

  it("each request's frame line describes the frame the wish starts from: the head's billed clip, or the genesis", async () => {
    const w = realShaped();
    const t = await setup(replayClient(w, "n001"), w);
    // n005 and n006 share the parent n004, and n007, n008 and n009 share n006: a run goes on past a
    // sibling, whose parent's clip is still current, and stops at the first node whose parent it re-asked.
    expect(await stepThrough(t, "--from")).toEqual([
      ["n001", 2],
      ["n002", 2],
      ["n003", 2],
      ["n004", 2],
      ["n005", 2],
      ["n007", 0],
    ]);
    expect(t.client.calls).toHaveLength(9);
    // Each request showed its parent's billed frame, re-probed after the parent was asked again.
    expect(t.client.calls.map((c) => framePathOf(userImage(c)?.data ?? ""))).toEqual(
      w.nodes.map((n) => (n.parent === null ? "world/frames/genesis.png" : `world/frames/${n.parent}-billed-probe-1-last.png`)),
    );
    const frame = (i: number) => /^Frame: (.*)$/m.exec(userText(t.client.calls[i] as ArbiterParams))?.[1];
    // With an image, the caption names the frame (the head and its wish), never the head's grant or price text.
    const caption = (head: string) =>
      `The image is the frame this wish starts from: the last frame of ${head}'s billed clip. Draw from the image, not from any text here.`;
    expect(frame(0)).toBe(`${GENESIS_FRAME_LINE} The image is this frame.`);
    // n004 after the once grant n003.
    expect(frame(3)).toBe(caption("n003"));
    // n005, a fork made on the trunk: its from_node n004 is the head.
    expect(frame(4)).toBe(caption("n004"));
    // n006 (an accrete after the fork), n008 (a second fork from n006) and n009 all start from the trunk's head.
    expect(frame(5)).toBe(caption("n004"));
    expect(frame(7)).toBe(caption("n006"));
    expect(frame(8)).toBe(caption("n006"));
    for (let i = 0; i < 9; i++) {
      expect(frame(i)).not.toContain("billed clip ended");
      if (i > 0) expect(frame(i)).not.toContain(GENESIS_FRAME_LINE);
      for (const n of w.nodes) expect(frame(i)).not.toContain(n.wish.text);
      for (const n of w.nodes) for (const text of [n.arbiter.grant.text, n.arbiter.price.text]) expect(frame(i)).not.toContain(text);
    }
    expect(userText(t.client.calls[3] as ArbiterParams).split("\n").map((l) => l.split(":")[0])).toEqual([
      "Wish",
      "Paid by",
      "Term",
      "Witness mode",
      "Frame",
      "Standing grants (for the ledger, price.taken_from and forks; draw one only where the image shows it)",
      "- n001 | grant",
      "- n002 | grant",
      "Ledger",
    ]);
  });

  it("a contradicts-only change stops (exit 3)", async () => {
    const w = realShaped();
    const t = await setup(replayClient(w, "n007", { n007: { contradicts: "n001" } }), w);
    expect(await main(["rewish", "--from", "n007", "--witness", "readback", "--yes"], t.deps)).toBe(3);
    const msg = t.err.join("\n");
    expect(msg).toContain("old: verdict fork, contradicts n002");
    expect(msg).toContain("new: verdict fork, contradicts n001");
    expect(JSON.stringify(nodeOf(t.read(), "n007"))).toBe(JSON.stringify(nodeOf(parseWorld(t.before), "n007")));
  });
});

describe("engine rewish: a run (one chain: --from asks one node, then stops at the next)", () => {
  it("re-asks --from in place: structure and lanes kept, answer and stamps replaced; stops at the next node (exit 2)", async () => {
    const t = await setup(clientFor(["n001"]));
    expect(await main([...RUN, "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(1);
    const w = t.read();
    expect(w.branches).toEqual(t.old.branches);
    expect(w.genesis).toEqual(t.old.genesis);
    const was = nodeOf(t.old, "n001");
    const now = nodeOf(w, "n001");
    expect({ id: now.id, branch: now.branch, parent: now.parent, order: now.order, wish: now.wish }).toEqual({
      id: was.id,
      branch: was.branch,
      parent: was.parent,
      order: was.order,
      wish: was.wish,
    });
    expect(now.lanes).toEqual(was.lanes); // paid clips are never dropped
    expect(now.status).toBe("probed");
    expect(now.source).toBe(was.source);
    expect(now.arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    expect(now.witnessed_at).not.toBe(was.witnessed_at);
    // The new stamps follow the new answer: t_price = witnessed_at + price.at_seconds.
    expect(Date.parse(now.t_price) - Date.parse(now.witnessed_at)).toBe(now.arbiter.price.at_seconds * 1000);
    for (const id of ["n002", "n003"]) expect(JSON.stringify(nodeOf(w, id))).toBe(JSON.stringify(nodeOf(t.old, id)));
    // Logs: its own transcript and answers, and labelled rows in the shared call log.
    const runs = readdirSync(join(t.cwd, "runs"));
    const transcript = runs.find((f) => /^rewish-readback-\d{8}T\d{6}Z\.md$/.test(f));
    expect(transcript).toBeDefined();
    expect(readFileSync(join(t.cwd, "runs", transcript ?? ""), "utf8").startsWith("# Rewish · readback\n")).toBe(true);
    expect(readFileSync(join(t.cwd, "runs/rewish-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(1);
    expect(readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8")).toContain('"label":"rewish:readback:n001"');
    expect(runs).not.toContain("seeds-answers.jsonl");
    const msg = t.err.join("\n");
    expect(msg).toContain("rewish stopped at n002: probe n001 first, then rewish --only n002");
    expect(msg).toContain("Saved: n001");
    expect(msg).toContain('Next: engine render n001 --probe --regen --reason "..." --yes, then engine rewish --only n002 --witness readback --yes');
    expect(() => planRender(w, "n002", "billed", "probe", true)).toThrow("re-probe n001's billed lane first");
  });

  it("from the last node it finishes (exit 0); the fork is asked on the branch it was made on; the closing line names the stale clips", async () => {
    const t = await setup(clientFor(["n003"]), probedWorld(["n001", "n002", "n003"]));
    expect(await main(["rewish", "--from", "n003", "--witness", "readback", "--yes"], t.deps)).toBe(0);
    // The fork was asked on the trunk (its parent's branch), so it saw n001 standing.
    expect(userText(t.client.calls[0] as ArbiterParams)).toContain("- n001 | grant: \"Rain falls across the yard.\"");
    expect(t.out.at(-1)).toContain("clips now predate their answers: n003");
  });

  it("sends the arbiter the request seeds run sent: the ledger line counts no clip credits", async () => {
    const t = await setup(clientFor(["n003"]));
    expect(ledger(t.old, "trunk").credits).toBeGreaterThan(0); // the old world has paid clips
    expect(await main(["rewish", "--from", "n003", "--witness", "readback", "--yes"], t.deps)).toBe(0);
    // A lane-free replay: the wishes before the node, with no clips at all.
    const bare = threeWishes();
    const l = ledger({ ...bare, nodes: bare.nodes.slice(0, 2) }, "trunk");
    expect(l.credits).toBe(0);
    expect(userText(t.client.calls[0] as ArbiterParams)).toContain(
      `Ledger: wishes ${l.wishes}, standing charges ${l.standing}, charge-wishes ${l.charge_wishes}, credits 0`,
    );
    expect(nodeOf(t.read(), "n002").lanes).toEqual(nodeOf(t.old, "n002").lanes); // lanes still carried onto the saved world
  });

  it("nodes before --from keep their answers byte for byte, and are not asked", async () => {
    const t = await setup(clientFor(["n002"]));
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(1);
    const w = t.read();
    expect(JSON.stringify(nodeOf(w, "n001"))).toBe(JSON.stringify(nodeOf(t.old, "n001")));
    expect(nodeOf(w, "n002").arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    // n002 was asked against the world n001 left: n001 stands.
    expect(userText(t.client.calls[0] as ArbiterParams)).toContain("- n001 | grant: \"Rain falls across the yard.\"");
  });

  it("--dry runs against the injected client and leaves world.json byte-identical", async () => {
    const t = await setup(clientFor(["n003"]));
    expect(await main(["rewish", "--from", "n003", "--witness", "readback", "--dry", "--yes"], t.deps)).toBe(0);
    expect(t.out[0]).toContain("rewish --dry: up to 1 arbiter calls");
    expect(t.out[0]).toContain("world/world.json is not touched");
    expect(t.client.calls).toHaveLength(1);
    expect(t.bytes()).toBe(t.before);
    const runs = readdirSync(join(t.cwd, "runs"));
    expect(runs.some((f) => /^rewish-dry-readback-\d{8}T\d{6}Z\.md$/.test(f))).toBe(true);
    expect(runs).not.toContain("rewish-answers.jsonl");
  });
});

describe("engine rewish: a change of structure stops it", () => {
  it("a verdict change stops at that node (exit 3), saving nothing for it or after it, and names old and new", async () => {
    const t = await setup(clientFor(["n002"], { n002: { verdict: "fork", contradicts: "n001" } }));
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(3);
    expect(t.client.calls).toHaveLength(1); // never asked for n003
    expect(t.bytes()).toBe(t.before);
    const msg = t.err.join("\n");
    expect(msg).toContain("rewish stopped at n002");
    expect(msg).toContain("old: verdict accrete, contradicts none, debt once");
    expect(msg).toContain("new: verdict fork, contradicts n001, debt once");
    expect(msg).toContain("Aaron's call");
    expect(msg).toContain("Resume with: engine rewish --from n002 --witness readback --yes");
    const transcript = readdirSync(join(t.cwd, "runs")).find((f) => f.startsWith("rewish-readback-"));
    const text = readFileSync(join(t.cwd, "runs", transcript ?? "missing"), "utf8");
    expect(text).toContain("## n002");
    expect(text).toContain("**No grant.** the new answer changes the structure");
  });

  it("a debt-kind change stops too", async () => {
    const t = await setup(clientFor(["n001"], { n001: { fields: { paid_by: "nearest", term: "one night" }, debt: { kind: "once" } } }));
    expect(await main([...RUN, "--yes"], t.deps)).toBe(3);
    expect(t.bytes()).toBe(t.before);
    expect(t.err.join("\n")).toContain("new: verdict accrete, contradicts none, debt once");
  });

  it("an arbiter failure stops the run (exit 1) and saves nothing for that node", async () => {
    const bad = { ...fresh("accrete-lamps"), price: { ...fixture("accrete-lamps").price, at_seconds: 4 } };
    const client = fakeClient([textResponse(bad), textResponse(bad)]);
    const t = await setup(client);
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(1);
    expect(t.bytes()).toBe(t.before);
    expect(t.err.join("\n")).toContain("rewish stopped at n002");
    expect(t.err.join("\n")).toContain("--from n002");
  });
});

describe("engine rewish --from --dry at a stale parent (B3 fix round)", () => {
  it("stops (exit 2) without pointing at a paid render: the next node would start from a probe a dry run cannot have", async () => {
    const t = await setup(clientFor(["n001"]));
    expect(await main([...RUN, "--dry", "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(1);
    const msg = t.err.join("\n");
    expect(msg).toContain("--dry stops here: n002 would start from n001's new probe, which a dry run cannot have");
    expect(msg).not.toContain("engine render");
    expect(msg).not.toContain("Saved:");
    expect(t.bytes()).toBe(t.before);
  });
});

/**
 * Shaped like today's real world (2 Nov): ten nodes; a once grant (n003); n006 a fork from n005 (b1);
 * n007 an accrete on the trunk; n008 and n009 forks from n007 (b2, b3); n010 an accrete after them.
 * Every node has its probes, all current.
 */
function todayShaped(): World {
  const wishes: Array<[string, ArbiterOut]> = [
    ["Let it rain.", fixture("accrete-rain")],
    ["Run a river beside the track.", answer("a river", "standing", "A river runs beside the track.", "The low buildings wash away.")],
    ["Light the trains' lamps, for one night.", fixture("accrete-lamps")],
    ["Let the near train run.", answer("the near train", "standing", "The near train runs.", "The rails wear thin.")],
    ["Bring the birds back.", answer("the birds", "standing", "The birds come back to the wires.", "The wires sag under the birds.")],
    ["Let the river run dry.", answer("the river", "standing", "The river runs dry.", "The bed cracks.", "fork", "n002")],
    ["Make the train longer.", answer("the train", "standing", "The train grows longer.", "The last carriage is taken.")],
    ["Let the rain stop.", answer("the rain", "standing", "The rain stops.", "The puddles are emptied.", "fork", "n001")],
    ["Let nothing here ever change again.", answer("nothing here", "standing", "Nothing changes.", "A pole is broken.", "fork", "n004")],
    ["Let me stay here.", answer("stay here", "standing", "A figure stays.", "A bench is worn away.")],
  ];
  let w = newWorld(DEFAULT_GENESIS);
  wishes.forEach(([text, a], i) => {
    w = apply(w, { branch: "trunk", wish: { text, paid_by: null, term: null }, arbiter: a, stamps: stampsAt(60 * i, a.price.at_seconds), source: "seed" }).world;
  });
  for (const n of w.nodes) for (const l of ["wished", "billed"] as const) w = render(w, n.id, l, "probe");
  return w;
}

describe("engine rewish --only (sub-plan B3: one node at a time, interleaved with its probe)", () => {
  const ONLY = (id: string) => ["rewish", "--only", id, "--witness", "readback", "--yes"];

  it("asks exactly one node in place, showing its parent's billed frame; every other node stays byte for byte", async () => {
    const t = await setup(clientFor(["n002"]), probedWorld(["n001", "n002", "n003"]));
    expect(await main(ONLY("n002"), t.deps)).toBe(0);
    expect(t.out[0]).toContain("rewish: 1 arbiter calls");
    expect(t.out[0]).toContain("n002 alone is asked again");
    expect(t.client.calls).toHaveLength(1);
    expect(framePathOf(userImage(t.client.calls[0]!)?.data ?? "")).toBe("world/frames/n001-billed-probe-0-last.png");
    const w = t.read();
    for (const id of ["n001", "n003"]) expect(JSON.stringify(nodeOf(w, id))).toBe(JSON.stringify(nodeOf(t.old, id)));
    expect(nodeOf(w, "n002").arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    expect(nodeOf(w, "n002").lanes).toEqual(nodeOf(t.old, "n002").lanes);
    expect(w.branches).toEqual(t.old.branches);
    expect(t.out.at(-1)).toContain("clips now predate their answers: n002");
    expect(readFileSync(join(t.cwd, "runs/rewish-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(1);
    // n003 now starts from a clip of n002's old answer: it refuses until n002 is probed again.
    expect(await main(ONLY("n003"), t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe("probe n002 first, then rewish --only n003: the arbiter looks at n002's billed last frame");
    expect(t.client.calls).toHaveLength(1);
  });

  it("refuses (exit 2) before the cost line and any call while the parent's billed frame is stale", async () => {
    const w = probedWorld(["n001", "n002"]);
    w.nodes[0] = { ...w.nodes[0]!, witnessed_at: "2026-11-02T11:00:00.000Z" };
    const t = await setup(clientFor([]), w);
    expect(await main(ONLY("n002"), t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe("probe n001 first, then rewish --only n002: the arbiter looks at n001's billed last frame");
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
    expect(t.bytes()).toBe(t.before);
  });

  it("a change of structure stops it (exit 3): nothing saved, and the resume line uses --only", async () => {
    const t = await setup(clientFor(["n002"], { n002: { verdict: "fork", contradicts: "n001" } }), probedWorld(["n001", "n002", "n003"]));
    expect(await main(ONLY("n002"), t.deps)).toBe(3);
    expect(t.bytes()).toBe(t.before);
    const msg = t.err.join("\n");
    expect(msg).toContain("old: verdict accrete, contradicts none, debt once");
    expect(msg).toContain("new: verdict fork, contradicts n001, debt once");
    expect(msg).toContain("Aaron's call");
    expect(msg).toContain("Resume with: engine rewish --only n002 --witness readback --yes");
  });

  it("--only and --from together exit 2; an unknown --only exits 2; neither exits 2", async () => {
    const t = await setup(clientFor([]));
    expect(await main(["rewish", "--only", "n002", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("--only and --from");
    expect(await main(ONLY("n404"), t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe('no node "n404"');
    expect(await main(["rewish", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(0);
    expect(t.out).toEqual([]);
  });

  it("keeps the guards: the finals refusal (exit 3), --dry leaves world.json byte-identical, no --yes refuses", async () => {
    const withFinal = render(render(probedWorld(["n001", "n002"]), "n001", "billed", "final"), "n002", "billed", "final");
    const f = await setup(clientFor([]), withFinal);
    expect(await main(ONLY("n002"), f.deps)).toBe(3);
    expect(f.err.at(-1)).toContain("n002 has a final");
    const t = await setup(clientFor(["n002"]));
    expect(await main(["rewish", "--only", "n002", "--witness", "readback"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toBe("Refusing without --yes.");
    expect(await main(["rewish", "--only", "n002", "--witness", "readback", "--dry", "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(1);
    expect(t.bytes()).toBe(t.before);
  });

  it("interleaved with probes, asks every node of a world shaped like the real one, one run each", async () => {
    const w = realShaped();
    const t = await setup(replayClient(w, "n001"), w);
    expect(await stepThrough(t, "--only")).toEqual(w.nodes.map((n) => [n.id, 0]));
    expect(t.client.calls).toHaveLength(9);
    expect(t.client.calls.map((c) => framePathOf(userImage(c)?.data ?? ""))).toEqual(
      w.nodes.map((n) => (n.parent === null ? "world/frames/genesis.png" : `world/frames/${n.parent}-billed-probe-1-last.png`)),
    );
    expect(JSON.stringify(t.read().branches)).toBe(JSON.stringify(w.branches));
  });

  it("a world shaped like today's real one (ten nodes): n002 to n010 one run each, each from its parent's new probe", async () => {
    const w = todayShaped();
    expect(w.branches.map((b) => [b.id, b.from_node])).toEqual([["trunk", null], ["b1", "n005"], ["b2", "n007"], ["b3", "n007"]]);
    expect(w.nodes.map((n) => [n.id, n.branch, n.parent])).toEqual([
      ["n001", "trunk", null],
      ["n002", "trunk", "n001"],
      ["n003", "trunk", "n002"],
      ["n004", "trunk", "n003"],
      ["n005", "trunk", "n004"],
      ["n006", "b1", "n005"],
      ["n007", "trunk", "n005"],
      ["n008", "b2", "n007"],
      ["n009", "b3", "n007"],
      ["n010", "trunk", "n007"],
    ]);
    // n001 passed Gate P and keeps its answer: mark it asked so the loop starts at n002, as the controller's will.
    const t = await setup(replayClient(w, "n002"), { ...w, nodes: w.nodes.map((n) => (n.id === "n001" ? { ...n, arbiter: { ...n.arbiter, reasoning: `rewished: ${n.arbiter.reasoning}` } } : n)) });
    const runs = await stepThrough(t, "--only");
    expect(runs).toEqual(w.nodes.slice(1).map((n) => [n.id, 0]));
    expect(t.client.calls.map((c) => framePathOf(userImage(c)?.data ?? ""))).toEqual(
      w.nodes.slice(1).map((n) => `world/frames/${n.parent}-billed-probe-${n.parent === "n001" ? 0 : 1}-last.png`),
    );
    const now = t.read();
    expect(JSON.stringify(now.branches)).toBe(JSON.stringify(w.branches));
    for (const n of now.nodes) expect([n.branch, n.parent, n.arbiter.verdict, n.arbiter.contradicts]).toEqual([nodeOf(w, n.id).branch, nodeOf(w, n.id).parent, nodeOf(w, n.id).arbiter.verdict, nodeOf(w, n.id).arbiter.contradicts]);
  });
});
