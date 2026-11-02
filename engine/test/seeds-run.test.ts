import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { recordRender, planRender } from "../src/chain.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { ownNodes } from "../src/graph.ts";
import { parseWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import type { ArbiterParams } from "../src/arbiter.ts";
import { GENESIS_FRAME_LINE } from "../src/laws.ts";
import { echoClient, userText } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { BANNED, clock } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));
const RUN = ["seeds", "run", "seeds.yaml", "--witness", "readback"];

function setup(client: FakeClient = echoClient()) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-seeds-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  mkdirSync(join(cwd, "world"));
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {
      throw new Error("a batch never asks at the terminal");
    },
    loadBanned: () => BANNED,
    interactive: false,
    runway: () => {
      throw new Error("seeds run makes no Runway call");
    },
    download: async () => {
      throw new Error("no download");
    },
  };
  const world = () => parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
  return { cwd, out, err, deps, client, world };
}

describe("engine seeds run (real): the canonical world", () => {
  it("prints the call count and refuses without --yes; nothing is written", async () => {
    const t = setup();
    expect(await main(RUN, t.deps)).toBe(3);
    expect(t.out[0]).toContain("seeds run: 10 arbiter calls");
    expect(t.out[0]).toContain("No Runway call; each seed is applied to world/world.json in order (readback, taken automatically)");
    expect(t.client.calls).toHaveLength(0);
    expect(existsSync(join(t.cwd, "world/world.json"))).toBe(false);
  });

  it("applies the ten seeds in order to world/world.json on the trunk, readback taken automatically", async () => {
    const t = setup();
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(10);
    const w = t.world();
    expect(w.genesis).toEqual({ panel: "est-line-2", frame: "world/frames/genesis.png", mode: "readback" });
    expect(w.nodes.map((n) => n.id)).toEqual(["n001", "n002", "n003", "n004", "n005", "n006", "n007", "n008", "n009", "n010"]);
    expect(ownNodes(w, "trunk")).toHaveLength(10);
    expect(w.nodes.every((n) => n.status === "unrendered" && n.source === "seed")).toBe(true);
    expect(w.nodes[0]?.wish.text).toBe("Let it rain.");
    expect(w.nodes[1]?.parent).toBe("n001");
    const transcript = readFileSync(join(t.cwd, "runs/seeds-readback.md"), "utf8");
    expect(transcript.startsWith("# Seeds run · readback\n")).toBe(true);
    expect(transcript).toContain("Applied to world/world.json in order, on the trunk. No Runway call.");
    expect(readFileSync(join(t.cwd, "runs/seeds-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(10);
    expect(readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8")).toContain('"label":"seeds:readback:s01"');
    expect(existsSync(join(t.cwd, "runs/round0-readback.md"))).toBe(false);
    expect(t.out.at(-1)).toBe("world/world.json: 10 nodes, 1 branches");
  });

  it("tells the arbiter the frame each wish starts from: the genesis, then the previous wish's billed clip", async () => {
    const t = setup();
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    const frame = (i: number) => /^Frame: (.*)$/m.exec(userText(t.client.calls[i] as ArbiterParams))?.[1] ?? "";
    expect(frame(0)).toBe(GENESIS_FRAME_LINE);
    const n1 = t.world().nodes[0];
    expect(frame(1)).toBe(`${GENESIS_FRAME_LINE} The frame starts where n001's billed clip ended: ${n1?.arbiter.grant.text} Then: ${n1?.arbiter.price.text}`);
  });

  it("is text only: no image block in any request, and no frame in the call or answers logs", async () => {
    const t = setup();
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(10);
    for (const c of t.client.calls) expect(typeof c.messages[0]?.content).toBe("string");
    for (const f of ["arbiter-calls.jsonl", "seeds-answers.jsonl"]) {
      const rows = readFileSync(join(t.cwd, "runs", f), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
      expect(rows).toHaveLength(10);
      for (const r of rows) expect(r).not.toHaveProperty("frame");
    }
  });

  it("keeps the genesis of an existing empty world", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), { ...threeWishes(), nodes: [], genesis: { panel: "est-line-1", frame: "world/frames/genesis.png", mode: "silent" } });
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.world().genesis).toEqual({ panel: "est-line-1", frame: "world/frames/genesis.png", mode: "readback" });
  });

  it("refuses a world that already has nodes (exit 3), before the cost line and any call", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    expect(await main([...RUN, "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("already has 3 nodes");
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
  });

  it("--force moves the old world aside (never deletes it) and writes the new one", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    const old = readFileSync(join(t.cwd, "world/world.json"), "utf8");
    expect(await main([...RUN, "--force", "--yes"], t.deps)).toBe(0);
    const aside = readdirSync(join(t.cwd, "world")).filter((f) => f.startsWith("world-before-seeds-"));
    expect(aside).toHaveLength(1);
    expect(aside[0]).toMatch(/^world-before-seeds-\d{8}T\d{6}\.\d{3}Z\.json$/);
    expect(readFileSync(join(t.cwd, "world", aside[0] ?? ""), "utf8")).toBe(old);
    expect(t.world().nodes).toHaveLength(10);
  });

  it("--force refuses (exit 3) rather than overwrite an aside file of the same name", async () => {
    const t = setup();
    t.deps.now = () => new Date("2026-11-02T10:00:00.123Z");
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    const old = readFileSync(join(t.cwd, "world/world.json"), "utf8");
    writeFileSync(join(t.cwd, "world/world-before-seeds-20261102T100000.123Z.json"), "an earlier aside");
    expect(await main([...RUN, "--force", "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("world-before-seeds-20261102T100000.123Z.json already exists");
    expect(readFileSync(join(t.cwd, "world/world-before-seeds-20261102T100000.123Z.json"), "utf8")).toBe("an earlier aside");
    expect(readFileSync(join(t.cwd, "world/world.json"), "utf8")).toBe(old);
    expect(t.client.calls).toHaveLength(0);
  });

  it("--force does nothing before --yes", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    expect(await main([...RUN, "--force"], t.deps)).toBe(3);
    expect(readdirSync(join(t.cwd, "world"))).toEqual(["world.json"]);
  });

  it("--force refuses a world with rendered clips: paid work is never moved by a flag", async () => {
    const t = setup();
    const w = threeWishes();
    const rendered = recordRender(w, planRender(w, "n001", "wished", "probe", false), { task_id: "t", credits: 24 });
    await saveWorld(join(t.cwd, "world/world.json"), rendered);
    expect(await main([...RUN, "--force", "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("has rendered clips");
    expect(t.client.calls).toHaveLength(0);
  });

  it("--force with --dry is a usage error", async () => {
    const t = setup();
    expect(await main(["seeds", "run", "seeds.yaml", "--dry", "--force", "--yes"], t.deps)).toBe(2);
  });

  it("saves after every seed, so a stop part-way keeps the seeds already applied", async () => {
    const echo = echoClient();
    let n = 0;
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        n += 1;
        if (n === 4) throw new Error("a bug");
        return echo.create(p);
      },
    };
    const t = setup(client);
    expect(await main([...RUN, "--yes"], t.deps)).toBe(1);
    expect(t.world().nodes).toHaveLength(3);
    expect(readFileSync(join(t.cwd, "runs/seeds-readback.md"), "utf8")).toContain("**No grant.**");
  });
});
