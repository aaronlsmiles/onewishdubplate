import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { downloadTo } from "../src/runway-node.ts";
import { spentCredits } from "../src/runway.ts";
import type { TaskState } from "../src/runway.ts";
import { echoClient } from "./fake-client.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { FakeRunway } from "./fake-runway.ts";
import { clock } from "./fixtures.ts";

const CLIP = readFileSync(fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url)));
const OTHER = Buffer.from("a second output");
const SUCCEEDED = (cost = 28): TaskState => ({ id: "t-1", status: "SUCCEEDED", cost: { credits: cost }, output: [dataUrl(CLIP)] });

function setup(over: Partial<CliDeps> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-fetch-"));
  const rw: FakeRunway = fakeRunway([]);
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
    // fetch spends nothing, so it must never ask for the banned list
    loadBanned: () => {
      throw new Error("fetch asked for the banned list");
    },
    interactive: true,
    runway: () => {
      built += 1;
      return rw;
    },
    download: (url, dest) => downloadTo(url, dest),
    ...over,
  };
  const log = join(cwd, "runs/runway-calls.jsonl");
  const rows = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>) : []);
  return { cwd, rw, out, err, deps, rows, log, built: () => built, clip: join(cwd, "world/clips/n001-wished-probe-0.mp4") };
}

describe("engine fetch: the free re-download of a task's outputs", () => {
  it("a SUCCEEDED task: downloads to --out, logs a fetch row, prints the paths as JSON, exits 0", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", SUCCEEDED());
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(0);
    expect(t.rw.retrieved).toEqual(["t-1"]);
    expect(readFileSync(t.clip).equals(CLIP)).toBe(true);
    expect(t.rows()).toHaveLength(1);
    expect(t.rows()[0]).toEqual({
      time: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as unknown,
      event: "fetch",
      task_id: "t-1",
      status: "SUCCEEDED",
      cost_credits: 28,
      output_path: t.clip,
      output_paths: [t.clip],
    });
    expect(t.out).toHaveLength(1);
    expect(JSON.parse(t.out[0] ?? "")).toEqual({ task_id: "t-1", cost_credits: 28, paths: [t.clip] });
    expect(t.err).toEqual([]);
  });

  it("logs a relative --out and --log as absolute paths under the working directory", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", SUCCEEDED());
    expect(await main(["fetch", "--task", "t-1", "--out", "world/clips/x.mp4", "--log", "runs/other.jsonl"], t.deps)).toBe(0);
    const row = JSON.parse(readFileSync(join(t.cwd, "runs/other.jsonl"), "utf8")) as Record<string, unknown>;
    expect(row.output_path).toBe(join(t.cwd, "world/clips/x.mp4"));
    expect(existsSync(join(t.cwd, "world/clips/x.mp4"))).toBe(true);
    expect(existsSync(t.log)).toBe(false);
  });

  it("a SUCCEEDED task with no cost logs cost_credits null", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status: "SUCCEEDED", output: [dataUrl(CLIP)] });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(0);
    expect(t.rows()[0]).toMatchObject({ cost_credits: null });
  });

  it("several outputs: the first goes to --out, the rest beside it as -1, -2 before the extension", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status: "SUCCEEDED", cost: { credits: 28 }, output: [dataUrl(CLIP), dataUrl(OTHER), dataUrl(OTHER)] });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(0);
    const one = t.clip.replace(/\.mp4$/, "-1.mp4");
    const two = t.clip.replace(/\.mp4$/, "-2.mp4");
    expect(readFileSync(t.clip).equals(CLIP)).toBe(true);
    expect(readFileSync(one).equals(OTHER)).toBe(true);
    expect(existsSync(two)).toBe(true);
    expect(t.rows()[0]).toMatchObject({ output_path: t.clip, output_paths: [t.clip, one, two] });
    expect(JSON.parse(t.out[0] ?? "")).toMatchObject({ paths: [t.clip, one, two] });
  });

  it.each(["PENDING", "THROTTLED", "RUNNING", "running"])("a %s task: logs the row, says it is not cancelled, exits 4, writes no file", async (status) => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(4);
    expect(t.rows()[0]).toMatchObject({ event: "fetch", task_id: "t-1", status: status.toUpperCase(), cost_credits: null, output_path: null, output_paths: [] });
    expect(t.err.join("\n")).toContain(`task t-1 is ${status.toUpperCase()}; try again later (it is not cancelled).`);
    expect(existsSync(t.clip)).toBe(false);
    expect(t.out).toEqual([]);
  });

  it("a FAILED task: logs its cost, prints the failure and code, exits 1", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status: "FAILED", cost: { credits: 24 }, failure: "bad input", failureCode: "INPUT_PREPROCESSING.SAFETY.TEXT" });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.rows()[0]).toMatchObject({ event: "fetch", status: "FAILED", cost_credits: 24, output_path: null, output_paths: [] });
    expect(t.err.join("\n")).toContain("task t-1 FAILED: bad input [INPUT_PREPROCESSING.SAFETY.TEXT]");
    expect(existsSync(t.clip)).toBe(false);
  });

  it("a CANCELLED task exits 1 too", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status: "CANCELLED", cost: { credits: 0 } });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.rows()[0]).toMatchObject({ status: "CANCELLED", cost_credits: 0 });
  });

  it("a download failure keeps the row with download_error, says the URL has probably expired, exits 1", async () => {
    const t = setup({
      download: async () => {
        throw new Error("HTTP 403");
      },
    });
    t.rw.taskStates.set("t-1", SUCCEEDED());
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.rows()[0]).toMatchObject({ event: "fetch", status: "SUCCEEDED", cost_credits: 28, output_path: null, output_paths: [], download_error: "HTTP 403" });
    expect(t.err.join("\n")).toContain("task t-1 succeeded but the download failed (HTTP 403); its output URL has probably expired (outputs live 24-48 h).");
    expect(t.out).toEqual([]);
  });

  it("a failure on a later output keeps the paths already written", async () => {
    let n = 0;
    const t = setup({
      download: async (url, dest) => {
        n += 1;
        if (n === 2) throw new Error("HTTP 404");
        await downloadTo(url, dest);
      },
    });
    t.rw.taskStates.set("t-1", { id: "t-1", status: "SUCCEEDED", cost: { credits: 28 }, output: [dataUrl(CLIP), dataUrl(OTHER)] });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.rows()[0]).toMatchObject({ output_path: t.clip, output_paths: [t.clip], download_error: "HTTP 404" });
  });

  it("a succeeded task with no output URL is a failed download", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", { id: "t-1", status: "SUCCEEDED", cost: { credits: 28 }, output: [] });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.rows()[0]).toMatchObject({ output_path: null, output_paths: [], download_error: "no output URL" });
  });

  it("never replaces a file already at --out: the row says why and the file is untouched", async () => {
    const t = setup();
    t.rw.taskStates.set("t-1", SUCCEEDED());
    mkdirSync(join(t.clip, ".."), { recursive: true });
    writeFileSync(t.clip, "paid clip");
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(readFileSync(t.clip, "utf8")).toBe("paid clip");
    expect(String(t.rows()[0]?.download_error)).toContain("already exists");
    expect(t.rows()[0]).toMatchObject({ output_path: null });
  });

  it("a lookup that fails logs nothing and exits 1", async () => {
    const t = setup();
    expect(await main(["fetch", "--task", "t-9", "--out", t.clip], t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("could not look up task t-9");
    expect(t.rows()).toEqual([]);
  });

  it("a client that cannot be built (no RUNWAYML_API_SECRET) is a one-line failure, not a stack", async () => {
    const t = setup({
      runway: () => {
        throw new Error("The RUNWAYML_API_SECRET environment variable is missing or empty");
      },
    });
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("RUNWAYML_API_SECRET");
  });

  it("needs --task and --out (exit 2, usage listing fetch), builds no client, and takes no positional", async () => {
    for (const argv of [["fetch"], ["fetch", "--task", "t-1"], ["fetch", "--out", "x.mp4"], ["fetch", "--task", "t-1", "--out", "x.mp4", "extra"], ["fetch", "--task", "t-1", "--out", "x.mp4", "--yes"]]) {
      const t = setup();
      expect(await main(argv, t.deps)).toBe(2);
      expect(t.err.join("\n")).toMatch(/engine fetch --task|Unknown option/);
      expect(t.built()).toBe(0);
      expect(t.rows()).toEqual([]);
    }
  });

  it("is free: no --yes, no banned list, and the hard stop is not consulted even when the log is full", async () => {
    const t = setup();
    mkdirSync(join(t.cwd, "runs"));
    writeFileSync(t.log, `${JSON.stringify({ event: "pre", call_id: "a", our_estimate: 9000 })}\n${JSON.stringify({ event: "final", call_id: "a", cost_credits: 9000 })}\n`);
    t.rw.taskStates.set("t-1", SUCCEEDED());
    expect(await main(["fetch", "--task", "t-1", "--out", t.clip], t.deps)).toBe(0);
    expect(t.rw.creates).toHaveLength(0);
    // a fetch row carries no call_id and no estimate, so it adds nothing to what the log has spent
    expect(spentCredits(t.rows()).credits).toBe(9000);
  });
});
