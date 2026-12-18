import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { planRender, recordRender, seedFor } from "../src/chain.ts";
import { EVAL_PROMPT, main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { nodeOf } from "../src/graph.ts";
import { downloadTo } from "../src/runway-node.ts";
import { spentCredits } from "../src/runway.ts";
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

/**
 * What `engine fetch` leaves behind, written by hand: the clip at --out and one row in --log with
 * time, event, task_id, status, cost_credits, output_path (absolute, as the hint prints it) and
 * output_paths. No call_id: the hard stop ignores it. For tests of adoption rules; the real command
 * has its own tests (fetch-cli.test.ts and the run-as-printed one below).
 */
function fetchByHand(cwd: string, clip: string, taskId: string, cost: number | null, bytes: Buffer = CLIP): void {
  mkdirSync(join(clip, ".."), { recursive: true });
  writeFileSync(clip, bytes);
  const row = { time: "2026-11-02T10:30:00.123456Z", event: "fetch", task_id: taskId, status: "SUCCEEDED", cost_credits: cost, output_path: clip, output_paths: [clip] };
  mkdirSync(join(cwd, "runs"), { recursive: true });
  appendFileSync(join(cwd, "runs/runway-calls.jsonl"), `${JSON.stringify(row)}\n`);
}

describe("engine render: the spend guard", () => {
  it("prints the estimate and refuses without --yes (exit 3); no client is built", async () => {
    const t = await setup();
    expect(await main(RENDER, t.deps)).toBe(3);
    expect(t.err).toEqual([
      "render n001 probe (wished 2 s + billed 3 s, gen4.5): estimate ~60 credits (≈ $0.60)",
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
      "Refusing: 6960 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7020, past the hard stop of 7000.",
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
  it("renders both lanes from the genesis frame (wished 2 s, billed 3 s), logs six rows, downloads, extracts last frames and saves the world", async () => {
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
        seconds: lane === "wished" ? 2 : 3,
        seed: seedFor("n001", 0),
        credits: 24,
        regen: 0,
        answer_at: n.witnessed_at,
      });
      expect(l.frame_in).toBe("world/frames/genesis.png");
      expect(l.frame_out).toBe(`world/frames/n001-${lane}-probe-0-last.png`);
      expect(readFileSync(join(t.cwd, l.probe?.path ?? ""))).toEqual(CLIP);
      expect(existsSync(join(t.cwd, l.frame_out ?? ""))).toBe(true);
    }
    const [wished, billed] = t.rw.creates;
    expect(wished?.body).toMatchObject({ model: "gen4.5", ratio: "1280:720", duration: 2, seed: seedFor("n001", 0), promptText: n.arbiter.grant.prompt });
    expect(billed?.body).toMatchObject({ duration: 3, seed: seedFor("n001", 0), promptText: n.arbiter.price.prompt });
    expect(wished?.body.promptImage).toBe(`data:image/png;base64,${readFileSync(GENESIS).toString("base64")}`);
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final", "pre", "created", "final"]);
    expect(t.rows()[3]).toMatchObject({ label: "render:n001:billed:probe:0", our_estimate: 36 });
    expect(t.rows()[0]).toMatchObject({
      label: "render:n001:wished:probe:0",
      our_estimate: 24,
      meta: { node: "n001", lane: "wished", kind: "probe", regen: 0, seconds: 2, frame_in: "world/frames/genesis.png" },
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

  it("chains both lanes of the next node from the parent's billed last frame, and a final needs the parent's billed final", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--yes"], t.deps)).toBe(0);
    const n2 = nodeOf(t.read(), "n002");
    expect(n2.lanes.billed.frame_in).toBe("world/frames/n001-billed-probe-0-last.png");
    expect(n2.lanes.wished.frame_in).toBe("world/frames/n001-billed-probe-0-last.png");
    const [, , wished, billed] = t.rw.creates;
    expect(wished?.body.promptImage).toBe(billed?.body.promptImage); // left and right share a first frame
    expect(await main(["render", "n002", "--final", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("render n001's final on the billed lane first");
  });

  it("a final on both lanes is 5 s each: the estimate is 120 credits", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    const before = t.err.length;
    expect(await main(["render", "n001", "--final"], t.deps)).toBe(3);
    expect(t.err[before]).toBe("render n001 final (wished 5 s + billed 5 s, gen4.5): estimate ~120 credits (≈ $1.20)");
    expect(await main(["render", "n001", "--final", "--lane", "billed"], t.deps)).toBe(3);
    expect(t.err.at(-2)).toBe("render n001 final (billed 5 s, gen4.5): estimate ~60 credits (≈ $0.60)");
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

describe("engine render: a paid clip is never lost or overwritten", () => {
  it("refuses (exit 3) when a lane's clip is already on disk, before any client is built", async () => {
    const t = await setup([OK(), OK()]);
    mkdirSync(join(t.cwd, "world/clips"), { recursive: true });
    writeFileSync(join(t.cwd, "world/clips/n001-billed-probe-0.mp4"), "paid bytes");
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("world/clips/n001-billed-probe-0.mp4 already exists");
    expect(t.err.join("\n")).toContain("--adopt");
    expect(t.err.join("\n")).toContain("moving it aside means the next render is a new paid call");
    expect(t.built()).toBe(0);
    expect(t.rows()).toEqual([]);
    expect(readFileSync(join(t.cwd, "world/clips/n001-billed-probe-0.mp4"), "utf8")).toBe("paid bytes");
  });

  it("a billed failure after the wished success keeps the wished clip in world.json and leaves billed empty (exit 1)", async () => {
    const t = await setup([OK(), { kind: "failed", failure: "flagged", cost: 24 }]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
    const n = nodeOf(t.read(), "n001");
    expect(n.lanes.wished.probe).toMatchObject({ task_id: "task-1", credits: 24 });
    expect(n.lanes.billed.probe).toBeUndefined();
    expect(n.status).toBe("unrendered");
  });

  it("a last-frame failure leaves the clip on disk and world.json unchanged (exit 1); --adopt then records it for free", async () => {
    const t = await setup([OK(30)]);
    // A directory where the last frame goes: ffmpeg cannot write it.
    mkdirSync(join(t.cwd, "world/frames/n001-wished-probe-0-last.png"), { recursive: true });
    const before = readFileSync(join(t.cwd, "world/world.json"));
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(readFileSync(join(t.cwd, "world/world.json"))).toEqual(before);
    expect(readFileSync(join(t.cwd, "world/clips/n001-wished-probe-0.mp4"))).toEqual(CLIP);
    expect(t.err.join("\n")).toContain("--adopt");
    rmdirSync(join(t.cwd, "world/frames/n001-wished-probe-0-last.png"));
    const rowsBefore = t.rows().length;
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(t.built()).toBe(1); // only the paid run built a client
    expect(t.rows()).toHaveLength(rowsBefore); // adopt writes nothing to the spend log
    const l = nodeOf(t.read(), "n001").lanes.wished;
    expect(l.probe).toEqual({
      path: "world/clips/n001-wished-probe-0.mp4",
      task_id: "task-1",
      model: "gen4.5",
      seconds: 2,
      seed: seedFor("n001", 0),
      credits: 30,
      regen: 0,
      answer_at: nodeOf(t.read(), "n001").witnessed_at,
    });
    expect(l.frame_out).toBe("world/frames/n001-wished-probe-0-last.png");
    expect(existsSync(join(t.cwd, l.frame_out ?? ""))).toBe(true);
    expect(t.out.join("\n")).toContain("adopted task-1");
  });

  it("--adopt exits 1 with a plain message when no logged call succeeded with its clip on disk", async () => {
    const t = await setup();
    expect(await main([...RENDER, "--adopt"], t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("nothing to adopt for n001 wished probe 0");
    expect(t.built()).toBe(0);
  });

  it("--adopt takes no --regen or --reason, and --task-id needs --adopt", async () => {
    const t = await setup();
    expect(await main([...RENDER, "--adopt", "--regen", "--reason", "x"], t.deps)).toBe(2);
    expect(await main([...RENDER, "--task-id", "task-1", "--yes"], t.deps)).toBe(2);
  });

  it("a timeout prints the engine's own fetch command; a hand-placed file is refused, and a fetch row makes it adoptable at the fetch's cost", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    const clip = join(t.cwd, "world/clips/n001-wished-probe-0.mp4");
    const log = join(t.cwd, "runs/runway-calls.jsonl");
    expect(t.err.join("\n")).toContain(`npm run engine -- fetch --task task-1 --out ${clip} --log ${log}`);
    expect(t.err.join("\n")).toContain("engine render n001 --probe --lane wished --adopt --task-id task-1");
    // The repeat guard names the outcome and the way out.
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("timed out");
    expect(t.err.at(-1)).toContain("fetch it first (npm run engine -- fetch --task task-1");
    expect(t.err.at(-1)).toContain("--adopt --task-id task-1");
    // A file put there by hand, with no row in the log, proves nothing: refused.
    mkdirSync(join(clip, ".."), { recursive: true });
    writeFileSync(clip, CLIP);
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-1"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("not adoptable");
    expect(t.err.at(-1)).toContain("engine fetch");
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(1);
    // A fetch row for the clip makes it that task's output.
    fetchByHand(t.cwd, clip, "task-1", 28);
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-9"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-1"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toMatchObject({ task_id: "task-1", credits: 28, regen: 0 });
    expect(t.out.join("\n")).toContain("the engine fetch row's cost");
    expect(t.out.join("\n")).toContain("the spend log stays the truth");
    expect(spentCredits(t.rows()).credits).toBe(30); // the timed-out call is still held at max(24, 30)
  });

  it("the printed fetch command runs as printed through main, and --adopt --task-id accepts its row at the fetched cost", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    const clip = join(t.cwd, "world/clips/n001-wished-probe-0.mp4");
    const printed = t.err.find((l) => l.includes("npm run engine -- fetch"));
    const command = /npm run engine -- (fetch .*?--log \S+)/.exec(printed ?? "")?.[1];
    if (command === undefined) throw new Error(`no fetch command in: ${t.err.join(" | ")}`);
    // Still running on Runway's side: the printed command says so and writes nothing.
    t.rw.taskStates.set("task-1", { id: "task-1", status: "RUNNING" });
    expect(await main(command.split(" "), t.deps)).toBe(4);
    expect(existsSync(clip)).toBe(false);
    // The task finished: the same command downloads the clip and writes the row.
    t.rw.taskStates.set("task-1", { id: "task-1", status: "SUCCEEDED", cost: { credits: 28 }, output: [dataUrl(CLIP)] });
    expect(await main(command.split(" "), t.deps)).toBe(0);
    expect(readFileSync(clip).equals(CLIP)).toBe(true);
    expect(t.rows().filter((r) => r.event === "fetch").map((r) => r.status)).toEqual(["RUNNING", "SUCCEEDED"]);
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-1"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toMatchObject({ task_id: "task-1", credits: 28, regen: 0 });
    expect(t.out.join("\n")).toContain("the engine fetch row's cost");
  });

  it("a download failure writes a download_error row, exits 1 and settles at the final's cost; fetched by hand, --adopt records it", async () => {
    const t = await setup([OK(24)], threeWishes(), {
      download: async () => {
        throw new Error("HTTP 403");
      },
    });
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(t.rows()[2]).toMatchObject({ status: "SUCCEEDED", cost_credits: 24, output_path: null, download_error: "HTTP 403" });
    expect(spentCredits(t.rows())).toEqual({ credits: 24, calls: 1, reserved: 0 });
    const clip = join(t.cwd, "world/clips/n001-wished-probe-0.mp4");
    expect(t.err.join("\n")).toContain(`npm run engine -- fetch --task task-1 --out ${clip}`);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toBeUndefined();
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("its download failed");
    fetchByHand(t.cwd, clip, "task-1", 24);
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toMatchObject({ task_id: "task-1", credits: 24 });
  });

  it("the repeat guard: succeeded but not recorded says --adopt; failed says --reason", async () => {
    const t = await setup([OK(), { kind: "failed", failure: "x", cost: 24 }]);
    mkdirSync(join(t.cwd, "world/frames/n001-wished-probe-0-last.png"), { recursive: true });
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("succeeded");
    expect(t.err.at(-1)).toContain("use --adopt");
    // With a reason it still never overwrites the paid clip.
    expect(await main([...RENDER, "--lane", "wished", "--reason", "again", "--yes"], t.deps)).toBe(3);
    expect(await main([...RENDER, "--lane", "billed", "--yes"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--lane", "billed", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("failed");
    expect(t.err.at(-1)).toContain('send it again with --reason "..."');
  });

  it("reloads world.json before saving: a slot that moved forward during the call is not overwritten (exit 1), and the clip is named as orphaned", async () => {
    const t = await setup([OK()]);
    const worldPath = join(t.cwd, "world/world.json");
    let changed: Buffer | null = null;
    t.deps.download = async (url, dest) => {
      // Another run records a probe on this slot while the call is out.
      const w = parseWorld(readFileSync(worldPath, "utf8"));
      await saveWorld(worldPath, recordRender(w, planRender(w, "n001", "wished", "probe", false), { task_id: "other", credits: 24 }));
      changed = readFileSync(worldPath);
      await downloadTo(url, dest);
    };
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(readFileSync(worldPath)).toEqual(changed);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.task_id).toBe("other");
    expect(existsSync(join(t.cwd, "world/clips/n001-wished-probe-0.mp4"))).toBe(true);
    expect(t.err.join("\n")).toContain("world.json changed while the call ran");
    expect(t.err.join("\n")).toContain("orphaned");
    expect(t.err.join("\n")).toContain("task task-1");
    expect(t.err.join("\n")).toContain("world/clips/n001-wished-probe-0.mp4");
    expect(t.err.join("\n")).not.toContain("--adopt");
  });

  it("reloads world.json before saving: a slot still emptier than the plan gets the --adopt hint, and --adopt then records the clip", async () => {
    const t = await setup([OK(), OK(24)]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(0); // probe regen 0, task-1
    const worldPath = join(t.cwd, "world/world.json");
    t.deps.download = async (url, dest) => {
      // Another run swaps the regen-0 probe for a different task: the slot is still at regen 0.
      const w = parseWorld(readFileSync(worldPath, "utf8"));
      const p = nodeOf(w, "n001").lanes.wished.probe;
      if (!p) throw new Error("fixture");
      await saveWorld(worldPath, {
        ...w,
        nodes: w.nodes.map((n) => (n.id === "n001" ? { ...n, lanes: { ...n.lanes, wished: { ...n.lanes.wished, probe: { ...p, task_id: "swapped" } } } } : n)),
      });
      await downloadTo(url, dest);
    };
    expect(await main([...RENDER, "--lane", "wished", "--regen", "--reason", "sign text", "--yes"], t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("world.json changed while the call ran");
    expect(t.err.at(-1)).toContain("engine render n001 --probe --lane wished --adopt");
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.task_id).toBe("swapped");
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toMatchObject({ task_id: "task-2", regen: 1, path: "world/clips/n001-wished-probe-1.mp4" });
  });
});

describe("engine render: finals, the D12 cap and the lane hint", () => {
  it("a second regeneration of a final refuses (exit 3) before any client", async () => {
    const t = await setup([OK(), OK(), OK(60), OK(60), OK(60)]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n001", "--final", "--lane", "wished", "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates.at(-1)?.body.seed).toBe(seedFor("n001", 0)); // the probe's seed
    expect(await main(["render", "n001", "--final", "--lane", "wished", "--regen", "--reason", "a sign appeared", "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates.at(-1)?.body.seed).not.toBe(seedFor("n001", 0));
    const built = t.built();
    expect(await main(["render", "n001", "--final", "--lane", "wished", "--regen", "--reason", "once more", "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toBe("D12 allows one regeneration per final; a second is Aaron's call");
    expect(t.built()).toBe(built);
  });

  it("after a lane fails in --lane both, the filled lane's message suggests --lane for the other", async () => {
    const t = await setup([OK(), { kind: "failed", failure: "x", cost: 24 }]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("n001 already has a probe on the wished lane");
    expect(t.err.at(-1)).toContain("--lane billed");
  });
});

describe("engine render, eval and export: small guards", () => {
  it("scans --reason with the banned list before any call (exit 3) and never echoes the word", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--reason", "the zebrafoo sign", "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("--reason uses a word the project keeps out");
    expect(t.err.join("\n")).not.toContain("zebrafoo");
    expect(t.built()).toBe(0);
    expect(t.rows()).toEqual([]);
  });

  it("eval: a genesis frame too big to send exits 2 cleanly (RequestError), with no client", async () => {
    const t = await setup([OK()]);
    writeFileSync(join(t.cwd, "world/frames/genesis.png"), Buffer.alloc(4_000_000, 1));
    expect(await main(["eval", "--yes"], t.deps)).toBe(2);
    expect(t.err.join("\n")).toContain("too big to send inline");
    expect(t.built()).toBe(0);
  });

  async function rendered() {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    const w = t.read();
    const setLane = async (lane: "wished" | "billed", frame: string) => {
      const cur = t.read();
      const src = join(t.cwd, nodeOf(cur, "n001").lanes[lane].frame_out ?? "");
      mkdirSync(join(t.cwd, frame, ".."), { recursive: true });
      copyFileSync(src, join(t.cwd, frame));
      await saveWorld(join(t.cwd, "world/world.json"), {
        ...cur,
        nodes: cur.nodes.map((n) => (n.id === "n001" ? { ...n, lanes: { ...n.lanes, [lane]: { ...n.lanes[lane], frame_out: frame } } } : n)),
      });
    };
    return { t, w, setLane };
  }

  it("export refuses (exit 1) a frame outside world/frames/", async () => {
    const { t, setLane } = await rendered();
    await setLane("wished", "world/elsewhere/n001-wished-probe-0-last.png");
    expect(await main(["export"], t.deps)).toBe(1);
    expect(t.err.at(-1)).toContain("outside world/frames/");
    expect(t.err.at(-1)).toContain("world/elsewhere/n001-wished-probe-0-last.png");
    expect(existsSync(join(t.cwd, "web/public/world/world.json"))).toBe(false);
  });

  it("export refuses (exit 1) two frames with the same file name", async () => {
    const { t, setLane } = await rendered();
    await setLane("billed", "world/frames/sub/n001-wished-probe-0-last.png");
    expect(await main(["export"], t.deps)).toBe(1);
    expect(t.err.at(-1)).toContain("share the file name n001-wished-probe-0-last.png");
    expect(existsSync(join(t.cwd, "web/public/world/world.json"))).toBe(false);
  });
});

describe("engine render --adopt: provenance and the chain", () => {
  const CLIP_PATH = "world/clips/n001-wished-probe-0.mp4";
  const FRAME_DIR = "world/frames/n001-wished-probe-0-last.png";

  it("scenario A: a resend's bytes on disk are never recorded as the timed-out task", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }, OK(24)]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4); // task-1 times out
    mkdirSync(join(t.cwd, FRAME_DIR), { recursive: true }); // task-2's last frame will fail
    expect(await main([...RENDER, "--lane", "wished", "--reason", "resend after timeout", "--yes"], t.deps)).toBe(1);
    rmdirSync(join(t.cwd, FRAME_DIR));
    expect(readFileSync(join(t.cwd, CLIP_PATH))).toEqual(CLIP); // task-2's bytes
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-1"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("task-1");
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toBeUndefined();
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.task_id).toBe("task-2");
  });

  it("scenario B: an older task's fetch over the path is recorded as that task, never as the newer call", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }, OK(24)], threeWishes(), {
      download: async () => {
        throw new Error("HTTP 403");
      },
    });
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4); // task-1 times out
    expect(await main([...RENDER, "--lane", "wished", "--reason", "resend", "--yes"], t.deps)).toBe(1); // task-2: download_error
    // Aaron runs task-1's older fetch hint: its bytes land at the shared path.
    fetchByHand(t.cwd, join(t.cwd, CLIP_PATH), "task-1", 24);
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-2"], t.deps)).toBe(3);
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toMatchObject({ task_id: "task-1", credits: 24 });
  });

  it("the newest write to the path wins: an older write is refused (exit 3), naming both tasks", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }, OK(24)], threeWishes(), {
      download: async () => {
        throw new Error("HTTP 403");
      },
    });
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    expect(await main([...RENDER, "--lane", "wished", "--reason", "resend", "--yes"], t.deps)).toBe(1);
    const clip = join(t.cwd, CLIP_PATH);
    fetchByHand(t.cwd, clip, "task-1", 24);
    fetchByHand(t.cwd, clip, "task-2", 24); // later: task-2's bytes replace task-1's
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-1"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("task-1");
    expect(t.err.at(-1)).toContain("task-2");
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toBeUndefined();
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.task_id).toBe("task-2");
  });

  it("an engine final's own write is refused once a later fetch wrote over it", async () => {
    const t = await setup([{ kind: "timeout", estimated: 30 }, OK(24)]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    mkdirSync(join(t.cwd, FRAME_DIR), { recursive: true });
    expect(await main([...RENDER, "--lane", "wished", "--reason", "resend", "--yes"], t.deps)).toBe(1); // task-2 wrote the path
    rmdirSync(join(t.cwd, FRAME_DIR));
    fetchByHand(t.cwd, join(t.cwd, CLIP_PATH), "task-1", 24); // then task-1's fetch replaced it
    expect(await main([...RENDER, "--lane", "wished", "--adopt", "--task-id", "task-2"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("task-2");
    expect(t.err.at(-1)).toContain("task-1");
  });

  it("refuses (exit 3) a stale chain input: the parent's billed final was regenerated after the child's call", async () => {
    const t = await setup([OK(), OK(), OK(), OK(), OK(60), OK(60), OK(60), OK(60)]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n001", "--final", "--yes"], t.deps)).toBe(0);
    mkdirSync(join(t.cwd, "world/frames/n002-wished-final-0-last.png"), { recursive: true });
    expect(await main(["render", "n002", "--final", "--lane", "wished", "--yes"], t.deps)).toBe(1); // paid, not recorded
    rmdirSync(join(t.cwd, "world/frames/n002-wished-final-0-last.png"));
    expect(await main(["render", "n001", "--final", "--lane", "billed", "--regen", "--reason", "a sign", "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--final", "--lane", "wished", "--adopt"], t.deps)).toBe(3);
    const line = t.err.at(-1) ?? "";
    expect(line).toContain("world/frames/n001-billed-final-0-last.png");
    expect(line).toContain("world/frames/n001-billed-final-1-last.png");
    expect(line).toContain("the parent changed after the call");
    expect(nodeOf(t.read(), "n002").lanes.wished.final).toBeUndefined();
  });

  it("a wished-lane adopt checks its input against the parent's billed frame: a billed re-probe makes it stale, a wished one does not", async () => {
    const t = await setup([OK(), OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    mkdirSync(join(t.cwd, "world/frames/n002-wished-probe-0-last.png"), { recursive: true });
    expect(await main(["render", "n002", "--probe", "--lane", "wished", "--yes"], t.deps)).toBe(1); // paid, not recorded
    rmdirSync(join(t.cwd, "world/frames/n002-wished-probe-0-last.png"));
    expect(t.rows().at(-3)).toMatchObject({ event: "pre", meta: { node: "n002", lane: "wished", frame_in: "world/frames/n001-billed-probe-0-last.png" } });
    // The parent's wished lane moving changes nothing for the child.
    expect(await main([...RENDER, "--lane", "wished", "--regen", "--reason", "sign", "--yes"], t.deps)).toBe(0);
    // The parent's billed lane moving does: the child's input is now n001's billed probe 1.
    expect(await main([...RENDER, "--lane", "billed", "--regen", "--reason", "match", "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--lane", "wished", "--adopt"], t.deps)).toBe(3);
    const line = t.err.at(-1) ?? "";
    expect(line).toContain("the parent changed after the call");
    expect(line).toContain("world/frames/n001-billed-probe-0-last.png");
    expect(line).toContain("world/frames/n001-billed-probe-1-last.png");
    expect(nodeOf(t.read(), "n002").lanes.wished.probe).toBeUndefined();
  });

  it("a wished-lane adopt is recorded when only the parent's wished lane moved", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    mkdirSync(join(t.cwd, "world/frames/n002-wished-probe-0-last.png"), { recursive: true });
    expect(await main(["render", "n002", "--probe", "--lane", "wished", "--yes"], t.deps)).toBe(1);
    rmdirSync(join(t.cwd, "world/frames/n002-wished-probe-0-last.png"));
    expect(await main([...RENDER, "--lane", "wished", "--regen", "--reason", "sign", "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--lane", "wished", "--adopt"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n002").lanes.wished).toMatchObject({
      frame_in: "world/frames/n001-billed-probe-0-last.png",
      probe: { task_id: "task-3", seconds: 2 },
    });
  });

  it("refuses (exit 3) a logged call whose length is not the slot's: meta.seconds, or our_estimate / 12 without it", async () => {
    const t = await setup([OK(36)]);
    const frameDir = "world/frames/n001-billed-probe-0-last.png";
    mkdirSync(join(t.cwd, frameDir), { recursive: true });
    expect(await main([...RENDER, "--lane", "billed", "--yes"], t.deps)).toBe(1); // a 3 s billed probe, paid, not recorded
    rmdirSync(join(t.cwd, frameDir));
    const log = join(t.cwd, "runs/runway-calls.jsonl");
    const original = readFileSync(log, "utf8");
    expect(t.rows()[0]).toMatchObject({ event: "pre", our_estimate: 36, meta: { seconds: 3 } });
    const rewrite = (f: (pre: Record<string, unknown>) => void) => {
      const rows = original.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
      const pre = rows[0];
      if (!pre) throw new Error("fixture");
      f(pre);
      writeFileSync(log, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    };
    // Logged as a 2 s call (round 1's billed probes were 2 s): refused.
    rewrite((pre) => {
      (pre.meta as Record<string, unknown>).seconds = 2;
    });
    expect(await main([...RENDER, "--lane", "billed", "--adopt"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("task-1 was a 2 s clip, but n001's billed probe is now 3 s");
    // No meta.seconds: the length is our_estimate / 12 (gen4.5).
    rewrite((pre) => {
      delete (pre.meta as Record<string, unknown>).seconds;
      pre.our_estimate = 24;
    });
    expect(await main([...RENDER, "--lane", "billed", "--adopt"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("was a 2 s clip");
    rewrite((pre) => {
      delete (pre.meta as Record<string, unknown>).seconds;
    });
    expect(await main([...RENDER, "--lane", "billed", "--adopt"], t.deps)).toBe(0); // 36 / 12 = 3 s
    expect(nodeOf(t.read(), "n001").lanes.billed.probe).toMatchObject({ task_id: "task-1", seconds: 3 });
  });

  it("refuses a stale chain input when the frame file changed under the same path (input_sha256)", async () => {
    const t = await setup([OK()]);
    mkdirSync(join(t.cwd, FRAME_DIR), { recursive: true });
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    rmdirSync(join(t.cwd, FRAME_DIR));
    writeFileSync(join(t.cwd, "world/frames/genesis.png"), Buffer.concat([readFileSync(GENESIS), Buffer.from([0])]));
    expect(await main([...RENDER, "--lane", "wished", "--adopt"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("the parent changed after the call");
  });
});

describe("engine render: a one-lane re-probe", () => {
  it("prints a note that the pair's seeds now differ (a note, not a refusal); none once both lanes match again", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main([...RENDER, "--lane", "wished", "--regen", "--reason", "sign", "--yes"], t.deps)).toBe(0);
    expect(t.err.join("\n")).toContain("the wished and billed probes of n001 will now have different seeds");
    const before = t.err.length;
    expect(await main([...RENDER, "--lane", "billed", "--regen", "--reason", "match", "--yes"], t.deps)).toBe(0);
    expect(t.err.slice(before).join("\n")).not.toContain("different seeds");
  });
});
