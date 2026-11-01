import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { seedFor } from "../src/chain.ts";
import { EVAL_PROMPT, main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { nodeOf } from "../src/graph.ts";
import { downloadTo } from "../src/runway-node.ts";
import { World } from "../src/schema.ts";
import type { World as WorldT } from "../src/schema.ts";
import { parseWorld, serializeWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { echoClient } from "./fake-client.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { FakeRunway, Outcome } from "./fake-runway.ts";
import { BANNED, clock } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

const GENESIS = fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url));
const CLIP = readFileSync(fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url)));
const OK = (cost = 24): Outcome => ({ kind: "ok", output: [dataUrl(CLIP)], cost, estimated: cost });

async function setup(outcomes: Outcome[] = [], world: WorldT | null = threeWishes(), over: Partial<CliDeps> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-render-"));
  mkdirSync(join(cwd, "world/frames"), { recursive: true });
  copyFileSync(GENESIS, join(cwd, "world/frames/genesis.png"));
  if (world) await saveWorld(join(cwd, "world/world.json"), world);
  const rw: FakeRunway = fakeRunway(outcomes);
  let built = 0;
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => echoClient(),
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {},
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      built += 1;
      return rw;
    },
    download: (url, dest) => downloadTo(url, dest),
    ...over,
  };
  const read = () => parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
  const rows = () =>
    existsSync(join(cwd, "runs/runway-calls.jsonl"))
      ? readFileSync(join(cwd, "runs/runway-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>)
      : [];
  return { cwd, rw, out, err, deps, read, rows, built: () => built };
}

const RENDER = ["render", "n001", "--probe"];

describe("engine render: the spend guard", () => {
  it("prints the estimate and refuses without --yes (exit 3); no client is built", async () => {
    const t = await setup();
    expect(await main(RENDER, t.deps)).toBe(3);
    expect(t.err).toEqual([
      "render n001 probe (wished + billed: 2 × 2 s gen4.5): estimate ~48 credits (≈ $0.48)",
      "Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.",
    ]);
    expect(t.built()).toBe(0);
    expect(t.rows()).toEqual([]);
  });

  it("refuses over --max-credits, and defaults it to 400", async () => {
    const t = await setup();
    expect(await main([...RENDER, "--yes", "--max-credits", "40"], t.deps)).toBe(3);
    expect(t.err[1]).toBe("Refusing: the estimate is over --max-credits 40.");
    expect(await main([...RENDER, "--yes", "--max-credits", "nope"], t.deps)).toBe(2);
    expect(t.built()).toBe(0);
  });

  it("refuses a run that would pass the 7,000-credit hard stop, counting finals and reserving open calls", async () => {
    const t = await setup([OK(), OK()]);
    mkdirSync(join(t.cwd, "runs"));
    const log = [
      { event: "pre", call_id: "a", our_estimate: 6000 },
      { event: "final", call_id: "a", cost_credits: 5900 },
      { event: "pre", call_id: "b", our_estimate: 1060 }, // no final yet: held at its estimate
    ];
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), log.map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err[1]).toBe(
      "Refusing: 6960 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7008, past the hard stop of 7000.",
    );
    expect(t.built()).toBe(0);
    expect(t.rw.creates).toHaveLength(0);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(0); // 6984: inside
  });

  it("refuses when the spend log cannot be read", async () => {
    const t = await setup();
    mkdirSync(join(t.cwd, "runs"));
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), "{not json\n");
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("line 1 is not valid JSON. The hard stop cannot be checked");
  });

  it("needs the banned list (exit 3 when OWD_BANNED_FILE is unset), before the --yes check", async () => {
    for (const argv of [[...RENDER, "--yes"], ["eval", "--yes"], ["export"]]) {
      const t = await setup([], threeWishes(), { loadBanned: () => loadBannedFromEnv({}) });
      expect(await main(argv, t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("OWD_BANNED_FILE is not set");
      expect(t.built()).toBe(0);
    }
  });

  it("scans each prompt before any call and never prints the word", async () => {
    const w = threeWishes();
    const n1 = w.nodes[0];
    if (!n1) throw new Error("fixture");
    const bad: WorldT = {
      ...w,
      nodes: [{ ...n1, arbiter: { ...n1.arbiter, price: { ...n1.arbiter.price, prompt: "The sky turns zebrafoo grey. No text on screen." } } }, ...w.nodes.slice(1)],
    };
    const t = await setup([OK(), OK()], bad);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("the billed prompt for n001 uses a word the project keeps out; no call was made");
    expect(t.err.join("\n")).not.toContain("zebrafoo");
    expect(t.built()).toBe(0);
  });
});

describe("engine render: a probe on both lanes", () => {
  it("renders both lanes from the genesis frame, logs six rows, downloads, extracts last frames and saves the world", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    const w = t.read();
    const n = nodeOf(w, "n001");
    expect(n.status).toBe("probed");
    for (const lane of ["wished", "billed"] as const) {
      const l = n.lanes[lane];
      expect(l.probe).toEqual({
        path: `world/clips/n001-${lane}-probe-0.mp4`,
        task_id: lane === "wished" ? "task-1" : "task-2",
        model: "gen4.5",
        seconds: 2,
        seed: seedFor("n001", 0),
        credits: 24,
        regen: 0,
      });
      expect(l.frame_in).toBe("world/frames/genesis.png");
      expect(l.frame_out).toBe(`world/frames/n001-${lane}-probe-0-last.png`);
      expect(readFileSync(join(t.cwd, l.probe?.path ?? ""))).toEqual(CLIP);
      expect(existsSync(join(t.cwd, l.frame_out ?? ""))).toBe(true);
    }
    const [wished, billed] = t.rw.creates;
    expect(wished?.body).toMatchObject({ model: "gen4.5", ratio: "1280:720", duration: 2, seed: seedFor("n001", 0), promptText: n.arbiter.grant.prompt });
    expect(billed?.body).toMatchObject({ seed: seedFor("n001", 0), promptText: n.arbiter.price.prompt });
    expect(wished?.body.promptImage).toBe(`data:image/png;base64,${readFileSync(GENESIS).toString("base64")}`);
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final", "pre", "created", "final"]);
    expect(t.rows()[0]).toMatchObject({
      label: "render:n001:wished:probe:0",
      our_estimate: 24,
      meta: { node: "n001", lane: "wished", kind: "probe", regen: 0, frame_in: "world/frames/genesis.png" },
      out: "world/clips/n001-wished-probe-0.mp4",
    });
    expect(t.out.join("\n")).toContain("n001: probed");
    expect(t.out.join("\n")).toContain("credits 48");
  });

  it("--lane wished renders one lane; the node stays unrendered until both have clips", async () => {
    const t = await setup([OK()]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates).toHaveLength(1);
    expect(nodeOf(t.read(), "n001").status).toBe("unrendered");
    expect(await main([...RENDER, "--lane", "sideways", "--yes"], t.deps)).toBe(2);
  });

  it("chains the next node from the last frames, and a final needs the parent's final", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--yes"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n002").lanes.billed.frame_in).toBe("world/frames/n001-billed-probe-0-last.png");
    expect(await main(["render", "n002", "--final", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("render n001's final on the wished lane first");
  });

  it("asks for exactly one of --probe or --final", async () => {
    const t = await setup();
    expect(await main(["render", "n001", "--yes"], t.deps)).toBe(2);
    expect(await main(["render", "n001", "--probe", "--final", "--yes"], t.deps)).toBe(2);
    expect(await main(["render", "n404", "--probe", "--yes"], t.deps)).toBe(2);
  });

  it("exits 1 with no world", async () => {
    const t = await setup([], null);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
  });
});

describe("engine render: regenerations, failures and repeats", () => {
  it("a regen needs --reason, which goes into the spend log's meta; credits add up per slot", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(2);
    expect(await main([...RENDER, "--regen", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("--regen needs --reason");
    expect(await main([...RENDER, "--regen", "--reason", "text appeared on the sign", "--yes"], t.deps)).toBe(0);
    const probe = nodeOf(t.read(), "n001").lanes.wished.probe;
    expect(probe).toMatchObject({ regen: 1, credits: 48, path: "world/clips/n001-wished-probe-1.mp4", seed: seedFor("n001", 1) });
    expect(t.rows()[6]).toMatchObject({ event: "pre", meta: { regen: 1, reason: "text appeared on the sign" } });
  });

  it("a failed task leaves the slot unrendered, logs the failure, stops before the other lane and is never resubmitted", async () => {
    const t = await setup([{ kind: "failed", failure: "Output flagged", failureCode: "SAFETY.OUTPUT.VIDEO", cost: 24 }, OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
    expect(t.rw.creates).toHaveLength(1);
    const n = nodeOf(t.read(), "n001");
    expect(n.status).toBe("unrendered");
    expect(n.lanes.wished.probe).toBeUndefined();
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(t.rows()[2]).toMatchObject({ status: "FAILED", failure: "Output flagged", failure_code: "SAFETY.OUTPUT.VIDEO", cost_credits: 24 });
    expect(t.err.join("\n")).toContain("the slot stays as it was in world.json");
  });

  it("sending a slot again after a failure needs --reason", async () => {
    const t = await setup([{ kind: "failed", failure: "x", cost: 24 }, OK(), OK()]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("was already sent once");
    expect(await main([...RENDER, "--lane", "wished", "--reason", "moderation false positive", "--yes"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.regen).toBe(0);
  });

  it("a timeout exits 4 and leaves the slot as it was", async () => {
    const t = await setup([{ kind: "timeout" }]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toBeUndefined();
  });
});

describe("engine eval", () => {
  it("prints its estimate and refuses without --yes", async () => {
    const t = await setup();
    expect(await main(["eval"], t.deps)).toBe(3);
    expect(t.err[0]).toBe("eval (one 2 s gen4.5 probe on the genesis frame): estimate ~24 credits (≈ $0.24)");
    expect(t.built()).toBe(0);
  });

  it("one 2 s Gen-4.5 probe on the genesis frame: three rows, a clip, a last frame, world.json untouched", async () => {
    const t = await setup([OK()]);
    const before = readFileSync(join(t.cwd, "world/world.json"));
    expect(await main(["eval", "--yes"], t.deps)).toBe(0);
    expect(readFileSync(join(t.cwd, "world/world.json"))).toEqual(before);
    expect(t.rw.creates[0]?.body).toMatchObject({ model: "gen4.5", duration: 2, seed: 1, ratio: "1280:720", promptText: EVAL_PROMPT });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(t.rows()[0]).toMatchObject({ label: "eval", our_estimate: 24, meta: { kind: "eval", frame_in: "world/frames/genesis.png" } });
    const out = String(t.rows()[2]?.output_path);
    expect(out).toMatch(/^world\/clips\/eval-\d{8}T\d{6}Z\.mp4$/);
    expect(existsSync(join(t.cwd, out))).toBe(true);
    expect(existsSync(join(t.cwd, out.replace(".mp4", "-last.png")))).toBe(true);
  });

  it("refuses a call that would pass the 7,000-credit hard stop, and makes no client call", async () => {
    const t = await setup([OK(), OK()]);
    mkdirSync(join(t.cwd, "runs"));
    const log = [
      { event: "pre", call_id: "a", our_estimate: 7000 },
      { event: "final", call_id: "a", cost_credits: 6977 }, // 6977 + 24 = 7001: one past
    ];
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), log.map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(await main(["eval", "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toBe(
      "Refusing: 6977 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7001, past the hard stop of 7000.",
    );
    expect(t.built()).toBe(0);
    expect(t.rw.creates).toHaveLength(0);
    // Landing exactly on 7,000 is allowed.
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), JSON.stringify({ event: "pre", call_id: "b", our_estimate: 6976 }) + "\n");
    expect(await main(["eval", "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates).toHaveLength(1);
  });

  it("runs before world.json exists, from the default genesis frame, and still writes no world", async () => {
    const t = await setup([OK()], null);
    expect(await main(["eval", "--yes"], t.deps)).toBe(0);
    expect(existsSync(join(t.cwd, "world/world.json"))).toBe(false);
  });
});

describe("engine export", () => {
  it("writes world.json, a poster per clip and every frame the lanes use, and the copy validates against World", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["export"], t.deps)).toBe(0);
    const dir = join(t.cwd, "web/public/world");
    const text = readFileSync(join(dir, "world.json"), "utf8");
    expect(() => World.parse(JSON.parse(text))).not.toThrow();
    expect(text).toBe(serializeWorld(t.read()));
    for (const f of ["genesis.png", "n001-wished-probe-0-last.png", "n001-billed-probe-0-last.png"]) {
      expect(existsSync(join(dir, "frames", f))).toBe(true);
    }
    for (const p of ["n001-wished-probe-0.png", "n001-billed-probe-0.png"]) {
      expect(readFileSync(join(dir, "posters", p)).subarray(1, 4).toString()).toBe("PNG");
    }
    expect(t.out.at(-1)).toBe("exported web/public/world/world.json (3 nodes, 2 branches), 2 posters, 3 frames");
  });

  it("refuses when a clip is missing (clips are gitignored)", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    rmSync(join(t.cwd, "world/clips/n001-wished-probe-0.mp4"));
    expect(await main(["export"], t.deps)).toBe(1);
    expect(t.err.at(-1)).toContain("world/clips/n001-wished-probe-0.mp4");
  });

  it("refuses a world that uses a banned word, without printing it", async () => {
    const w = threeWishes();
    const n1 = w.nodes[0];
    if (!n1) throw new Error("fixture");
    const t = await setup([], { ...w, nodes: [{ ...n1, arbiter: { ...n1.arbiter, reasoning: "a quuxbar here" } }, ...w.nodes.slice(1)] });
    expect(await main(["export"], t.deps)).toBe(3);
    expect(t.err.join("\n")).not.toContain("quuxbar");
    expect(existsSync(join(t.cwd, "web/public/world/world.json"))).toBe(false);
  });

  it("exits 1 with no world", async () => {
    const t = await setup([], null);
    expect(await main(["export"], t.deps)).toBe(1);
  });
});
