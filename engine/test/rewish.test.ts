import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArbiterParams } from "../src/arbiter.ts";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { planRender, recordRender } from "../src/chain.ts";
import type { Kind, LaneName } from "../src/chain.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { nodeOf } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import type { ArbiterOut, World } from "../src/schema.ts";
import { parseWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { fakeClient, textResponse, userText } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { BANNED, clock, fixture } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

function render(w: World, node: string, lane: LaneName, kind: Kind): World {
  const plan = planRender(w, node, lane, kind, false);
  return recordRender(w, plan, { task_id: `t-${node}-${lane}`, credits: plan.seconds * 12 });
}

/** The three-wish world with both probes rendered on n001 and n002 (paid clips that rewish must keep). */
function probedWorld(): World {
  let w = threeWishes();
  for (const n of ["n001", "n002"]) for (const l of ["wished", "billed"] as const) w = render(w, n, l, "probe");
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

describe("engine rewish: guards", () => {
  it("prints the cost line first and refuses without --yes (exit 3): no call, nothing written", async () => {
    const t = await setup(clientFor([]));
    expect(await main(RUN, t.deps)).toBe(3);
    expect(t.out[0]).toContain("rewish: 3 arbiter calls (claude-opus-5-5)");
    expect(t.out[0]).toContain("worst case 6 calls");
    expect(t.out[0]).toContain("No Runway call");
    expect(t.err.at(-1)).toBe("Refusing without --yes.");
    expect(t.client.calls).toHaveLength(0);
    expect(t.bytes()).toBe(t.before);
    expect(existsSync(join(t.cwd, "runs"))).toBe(false);
  });

  it("counts only --from and the nodes after it", async () => {
    const t = await setup(clientFor([]));
    expect(await main(["rewish", "--from", "n003", "--witness", "silent"], t.deps)).toBe(3);
    expect(t.out[0]).toContain("rewish: 1 arbiter calls");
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

describe("engine rewish: a full run", () => {
  it("re-asks every node in order, in place: structure and lanes kept, answers and stamps replaced", async () => {
    const t = await setup(clientFor(["n001", "n002", "n003"]));
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(3);
    const w = t.read();
    expect(w.branches).toEqual(t.old.branches);
    expect(w.genesis).toEqual(t.old.genesis);
    for (const was of t.old.nodes) {
      const now = nodeOf(w, was.id);
      expect({ id: now.id, branch: now.branch, parent: now.parent, order: now.order, wish: now.wish }).toEqual({
        id: was.id,
        branch: was.branch,
        parent: was.parent,
        order: was.order,
        wish: was.wish,
      });
      expect(now.lanes).toEqual(was.lanes); // paid clips are never dropped
      expect(now.status).toBe(was.status);
      expect(now.source).toBe(was.source);
      expect(now.arbiter.reasoning.startsWith("rewished: ")).toBe(true);
      expect(now.witnessed_at).not.toBe(was.witnessed_at);
    }
    expect(nodeOf(w, "n001").status).toBe("probed");
    // The fork was asked on the branch it was made on (the trunk, its parent's), so it saw n001 standing.
    expect(userText(t.client.calls[2] as ArbiterParams)).toContain("- n001 | grant: Rain falls across the yard.");
    // The new stamps follow the new answers: t_price = witnessed_at + price.at_seconds.
    const n2 = nodeOf(w, "n002");
    expect(Date.parse(n2.t_price) - Date.parse(n2.witnessed_at)).toBe(n2.arbiter.price.at_seconds * 1000);
    // Logs: its own transcript and answers, and labelled rows in the shared call log.
    const runs = readdirSync(join(t.cwd, "runs"));
    const transcript = runs.find((f) => /^rewish-readback-\d{8}T\d{6}Z\.md$/.test(f));
    expect(transcript).toBeDefined();
    expect(readFileSync(join(t.cwd, "runs", transcript ?? ""), "utf8").startsWith("# Rewish · readback\n")).toBe(true);
    expect(readFileSync(join(t.cwd, "runs/rewish-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(3);
    const calls = readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8");
    for (const n of ["n001", "n002", "n003"]) expect(calls).toContain(`"label":"rewish:readback:${n}"`);
    expect(runs).not.toContain("seeds-answers.jsonl");
  });

  it("sends the arbiter the requests seeds run sent: the ledger line counts no clip credits", async () => {
    const t = await setup(clientFor(["n001", "n002", "n003"]));
    expect(ledger(t.old, "trunk").credits).toBeGreaterThan(0); // the old world has paid clips
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    // A lane-free replay: the wishes before each node, with no clips at all.
    const bare = threeWishes();
    t.client.calls.forEach((params, i) => {
      const l = ledger({ ...bare, nodes: bare.nodes.slice(0, i) }, "trunk");
      const line = `Ledger: wishes ${l.wishes}, standing charges ${l.standing}, charge-wishes ${l.charge_wishes}, credits 0`;
      expect(l.credits).toBe(0);
      expect(userText(params)).toContain(line);
    });
    expect(nodeOf(t.read(), "n002").lanes).toEqual(nodeOf(t.old, "n002").lanes); // lanes still carried onto the saved world
  });

  it("nodes before --from keep their answers byte for byte, and are not asked", async () => {
    const t = await setup(clientFor(["n002", "n003"]));
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(2);
    const w = t.read();
    expect(JSON.stringify(nodeOf(w, "n001"))).toBe(JSON.stringify(nodeOf(t.old, "n001")));
    expect(nodeOf(w, "n002").arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    // n002 was asked against the world n001 left: n001 stands.
    expect(userText(t.client.calls[0] as ArbiterParams)).toContain("- n001 | grant: Rain falls across the yard.");
  });

  it("--dry runs against the injected client and leaves world.json byte-identical", async () => {
    const t = await setup(clientFor(["n001", "n002", "n003"]));
    expect(await main([...RUN, "--dry", "--yes"], t.deps)).toBe(0);
    expect(t.out[0]).toContain("rewish --dry: 3 arbiter calls");
    expect(t.out[0]).toContain("world/world.json is not touched");
    expect(t.client.calls).toHaveLength(3);
    expect(t.bytes()).toBe(t.before);
    const runs = readdirSync(join(t.cwd, "runs"));
    expect(runs.some((f) => /^rewish-dry-readback-\d{8}T\d{6}Z\.md$/.test(f))).toBe(true);
    expect(runs).not.toContain("rewish-answers.jsonl");
  });
});

describe("engine rewish: a change of structure stops it", () => {
  it("a verdict change stops at that node (exit 3), saving nothing for it or after it, and names old and new", async () => {
    const t = await setup(clientFor(["n001", "n002"], { n002: { verdict: "fork", contradicts: "n001" } }));
    expect(await main([...RUN, "--yes"], t.deps)).toBe(3);
    expect(t.client.calls).toHaveLength(2); // never asked for n003
    const w = t.read();
    // n001 was re-asked and saved before the stop: what was paid for is kept.
    expect(nodeOf(w, "n001").arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    expect(nodeOf(w, "n001").lanes).toEqual(nodeOf(t.old, "n001").lanes);
    // n002 and n003 are as they were on disk.
    for (const id of ["n002", "n003"]) expect(JSON.stringify(nodeOf(w, id))).toBe(JSON.stringify(nodeOf(t.old, id)));
    expect(w.branches).toEqual(t.old.branches);
    const msg = t.err.join("\n");
    expect(msg).toContain("rewish stopped at n002");
    expect(msg).toContain("old: verdict accrete, contradicts none, debt once");
    expect(msg).toContain("new: verdict fork, contradicts n001, debt once");
    expect(msg).toContain("Aaron's call");
  });

  it("a debt-kind change stops too", async () => {
    const t = await setup(clientFor(["n001"], { n001: { fields: { paid_by: "nearest", term: "one night" }, debt: { kind: "once" } } }));
    expect(await main([...RUN, "--yes"], t.deps)).toBe(3);
    expect(t.bytes()).toBe(t.before);
    expect(t.err.join("\n")).toContain("new: verdict accrete, contradicts none, debt once");
  });

  it("an arbiter failure stops the run (exit 1) and keeps the nodes already saved", async () => {
    const bad = { ...fresh("accrete-lamps"), price: { ...fixture("accrete-lamps").price, at_seconds: 4 } };
    const client = fakeClient([textResponse(fresh("accrete-rain")), textResponse(bad), textResponse(bad)]);
    const t = await setup(client);
    expect(await main([...RUN, "--yes"], t.deps)).toBe(1);
    const w = t.read();
    expect(nodeOf(w, "n001").arbiter.reasoning.startsWith("rewished: ")).toBe(true);
    expect(JSON.stringify(nodeOf(w, "n002"))).toBe(JSON.stringify(nodeOf(t.old, "n002")));
    expect(t.err.join("\n")).toContain("rewish stopped at n002");
    expect(t.err.join("\n")).toContain("--from n002");
  });
});
