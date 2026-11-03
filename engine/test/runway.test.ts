import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APIConnectionError, APIError, BadRequestError, InternalServerError } from "@runwayml/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COST,
  DEFAULT_MAX_CREDITS,
  HARD_STOP_CREDITS,
  RequestError,
  SpendLogError,
  SpendRefused,
  createTask,
  estimate,
  imageToVideoBody,
  parseSpendLog,
  requireYes,
  spentCredits,
  videoCredits,
} from "../src/runway.ts";
import type { ImageToVideoBody } from "../src/runway.ts";
import {
  CallStopped,
  VIDEO_TIMEOUT_MS,
  downloadTo,
  paidImageToVideo,
  RUNWAY_SH,
  pngDataUri,
  readSpend,
  runwaySdk,
  sha256Json,
} from "../src/runway-node.ts";
import type { PaidCall, PaidCallDeps } from "../src/runway-node.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { Outcome } from "./fake-runway.ts";

const BODY: ImageToVideoBody = imageToVideoBody({
  model: "gen4.5",
  promptImage: "data:image/png;base64,AAAA",
  promptText: "Rain falls across the yard. No text on screen.",
  duration: 2,
  seed: 7,
});

function lines(f: (err: (l: string) => void) => void): { lines: string[]; error: unknown } {
  const out: string[] = [];
  try {
    f((l) => out.push(l));
    return { lines: out, error: null };
  } catch (e) {
    return { lines: out, error: e };
  }
}

describe("estimate (the studio's COST table)", () => {
  it("prices gen4.5 at 12 and gen4_turbo at 5 credits a second", () => {
    expect(COST["gen4.5"]).toEqual(["video_per_s", 12]);
    expect(COST.gen4_turbo).toEqual(["video_per_s", 5]);
    expect(estimate("gen4.5", 2)).toBe(24);
    expect(estimate("gen4.5", 5)).toBe(60);
    expect(estimate("gen4_turbo", 5)).toBe(25);
  });

  it("defaults to 5 seconds and returns null for a model it does not know", () => {
    expect(estimate("gen4.5")).toBe(60);
    expect(estimate("veo3.1", 4)).toBeNull();
    expect(estimate("toString", 4)).toBeNull();
  });

  it("videoCredits prices a model the table has, with no null to carry", () => {
    expect(videoCredits("gen4.5", 5)).toBe(60);
    expect(videoCredits("gen4_turbo", 2)).toBe(10);
  });

  it("keeps the master plan's limits", () => {
    expect(HARD_STOP_CREDITS).toBe(7000);
    expect(DEFAULT_MAX_CREDITS).toBe(400);
  });
});

describe("requireYes (the studio's require_yes)", () => {
  it("prints the estimate and refuses without --yes, with the studio's words", () => {
    const r = lines((err) => requireYes({ yes: false, maxCredits: 400 }, 24, "render n001 probe", err));
    expect(r.error).toBeInstanceOf(SpendRefused);
    expect(r.lines).toEqual([
      "render n001 probe: estimate ~24 credits (≈ $0.24)",
      "Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.",
    ]);
  });

  it("refuses over --max-credits even with --yes", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 100 }, 120, "render n001 final", err));
    expect(r.error).toBeInstanceOf(SpendRefused);
    expect(r.lines[1]).toBe("Refusing: the estimate is over --max-credits 100.");
  });

  it("refuses an unknown cost when --max-credits is set", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 400 }, null, "video veo3.1", err));
    expect(r.lines).toEqual([
      "video veo3.1: estimate unknown cost (model not in COST; check the dashboard)",
      "Refusing: --max-credits 400 is set but the cost is unknown, so the ceiling cannot be checked.",
    ]);
    expect(r.error).toBeInstanceOf(SpendRefused);
  });

  it("refuses a run that would pass the hard stop, and allows one that lands on it", () => {
    const over = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 6977, hardStop: 7000 }, 24, "eval", err));
    expect(over.error).toBeInstanceOf(SpendRefused);
    expect(over.lines[1]).toBe(
      "Refusing: 6977 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7001, past the hard stop of 7000.",
    );
    const at = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 6976, hardStop: 7000 }, 24, "eval", err));
    expect(at.error).toBeNull();
    expect(at.lines).toEqual(["eval: estimate ~24 credits (≈ $0.24)"]);
  });

  it("checks the hard stop before --yes, so a dry look already says no", () => {
    const r = lines((err) => requireYes({ yes: false, maxCredits: 400, spent: 7000, hardStop: 7000 }, 24, "eval", err));
    expect(r.lines[1]).toContain("past the hard stop of 7000");
  });

  it("passes silently past the estimate line when everything holds", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 0, hardStop: 7000 }, 120, "render", err));
    expect(r.error).toBeNull();
  });
});

describe("spentCredits (what the hard stop counts)", () => {
  const pre = (call_id: string, our_estimate: number) => ({ event: "pre", call_id, our_estimate });
  it("counts final.cost_credits, and holds the estimate for a call with no final", () => {
    const s = spentCredits([
      pre("a", 24), { event: "created", call_id: "a", task_id: "t1" }, { event: "final", call_id: "a", cost_credits: 24 },
      pre("b", 60), { event: "final", call_id: "b", cost_credits: 48 },
      pre("c", 60), { event: "created", call_id: "c", task_id: "t3" }, { event: "timeout", call_id: "c", task_id: "t3" },
    ]);
    expect(s).toEqual({ credits: 24 + 48 + 60, calls: 3, reserved: 60 });
  });

  it("counts a failed task's billed cost", () => {
    expect(spentCredits([pre("a", 60), { event: "final", call_id: "a", status: "FAILED", cost_credits: 60 }]).credits).toBe(60);
  });

  it("holds the estimate when the final has no cost", () => {
    expect(spentCredits([pre("a", 24), { event: "final", call_id: "a", cost_credits: null }]).credits).toBe(24);
  });

  it("counts 0 for a submit Runway refused (4xx), and holds the estimate for a 5xx or a network error", () => {
    const s = spentCredits([
      pre("a", 24), { event: "submit_error", call_id: "a", status: 400 },
      pre("b", 24), { event: "submit_error", call_id: "b", status: 429 },
      pre("c", 24), { event: "submit_error", call_id: "c", status: 502 },
      pre("d", 24), { event: "submit_error", call_id: "d", status: 0 },
    ]);
    expect(s).toEqual({ credits: 48, calls: 4, reserved: 48 });
  });

  it("counts 0 only for 400, 401, 403, 404, 413, 422 and 429; any other 4xx (408, 409, 418) holds the estimate", () => {
    for (const status of [400, 401, 403, 404, 413, 422, 429]) {
      expect(spentCredits([pre("a", 24), { event: "submit_error", call_id: "a", status }]).credits).toBe(0);
    }
    for (const status of [408, 409, 418, 451]) {
      expect(spentCredits([pre("a", 24), { event: "submit_error", call_id: "a", status }])).toEqual({ credits: 24, calls: 1, reserved: 24 });
    }
  });

  it("a held call reserves the larger of our estimate and the API's estimated_cost_credits", () => {
    const held = (estimated: unknown) =>
      spentCredits([pre("a", 24), { event: "created", call_id: "a", task_id: "t", estimated_cost_credits: estimated }, { event: "timeout", call_id: "a", task_id: "t" }]);
    expect(held(120)).toEqual({ credits: 120, calls: 1, reserved: 120 });
    expect(held(10)).toEqual({ credits: 24, calls: 1, reserved: 24 });
    expect(held(null)).toEqual({ credits: 24, calls: 1, reserved: 24 });
    // A final with a cost still counts the cost, whatever the cap said.
    expect(
      spentCredits([pre("a", 24), { event: "created", call_id: "a", estimated_cost_credits: 120 }, { event: "final", call_id: "a", cost_credits: 24 }]).credits,
    ).toBe(24);
  });

  it("refuses a pre row whose call_id is missing or not a string", () => {
    expect(() => spentCredits([{ event: "pre", our_estimate: 24 }])).toThrow(SpendLogError);
    expect(() => spentCredits([{ event: "pre", call_id: 7, our_estimate: 24 }])).toThrow("call_id");
  });

  it("refuses a negative our_estimate, estimated_cost_credits or cost_credits", () => {
    expect(() => spentCredits([pre("a", -24)])).toThrow(SpendLogError);
    expect(() => spentCredits([pre("a", 24), { event: "created", call_id: "a", estimated_cost_credits: -1 }])).toThrow("negative");
    expect(() => spentCredits([pre("a", 24), { event: "final", call_id: "a", cost_credits: -24 }])).toThrow("negative");
    expect(() => spentCredits([{ event: "fetch", task_id: "t", cost_credits: -5 }])).toThrow("negative");
  });

  it("refuses (does not zero or hold) a submit_error for a call that also has a created row", () => {
    const rows = [pre("a", 24), { event: "created", call_id: "a", task_id: "t" }, { event: "submit_error", call_id: "a", status: 400 }];
    expect(() => spentCredits(rows)).toThrow(SpendLogError);
    expect(() => spentCredits([rows[0] ?? {}, rows[2] ?? {}, rows[1] ?? {}])).toThrow("both a created row and a submit_error");
  });

  it("ignores rows with no matching pre (the studio's fetch rows)", () => {
    expect(spentCredits([{ event: "fetch", task_id: "t", cost_credits: 60 }]).credits).toBe(0);
  });

  it("refuses to count a pre row with no numeric estimate", () => {
    expect(() => spentCredits([{ event: "pre", call_id: "a", our_estimate: null }])).toThrow(SpendLogError);
  });

  it("parseSpendLog names a bad line and skips blank ones", () => {
    expect(parseSpendLog('{"event":"pre"}\n\n{"event":"final"}\n')).toHaveLength(2);
    expect(() => parseSpendLog('{"event":"pre"}\n{oops\n')).toThrow("line 2 is not valid JSON");
    expect(() => parseSpendLog("[1]\n")).toThrow("line 1 is not a JSON object");
  });

  it("readSpend reads nothing from a log that does not exist yet", () => {
    expect(readSpend(join(mkdtempSync(join(tmpdir(), "owd-rw-")), "none.jsonl"))).toEqual({ rows: [], spent: { credits: 0, calls: 0, reserved: 0 } });
  });

  it("readSpend reads the log once and returns its rows with what they spent", () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const rows = [pre("a", 24), { event: "final", call_id: "a", cost_credits: 20 }];
    writeFileSync(join(dir, "log.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(readSpend(join(dir, "log.jsonl"))).toEqual({ rows, spent: { credits: 20, calls: 1, reserved: 0 } });
  });
});

describe("imageToVideoBody", () => {
  it("builds the gen4.5 body at 1280:720", () => {
    expect(BODY).toEqual({
      model: "gen4.5",
      promptImage: "data:image/png;base64,AAAA",
      promptText: "Rain falls across the yard. No text on screen.",
      ratio: "1280:720",
      duration: 2,
      seed: 7,
    });
  });

  it("refuses what the API would reject", () => {
    const ok = { model: "gen4.5" as const, promptImage: "x", promptText: "p", duration: 2, seed: 1 };
    expect(() => imageToVideoBody({ ...ok, duration: 1 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, duration: 2.5 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, seed: -1 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, seed: 4294967296 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptText: " " })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptText: "x".repeat(1001) })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptImage: "x".repeat(5_000_001) })).toThrow(RequestError);
  });

  it("pngDataUri inlines a PNG as base64", () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    writeFileSync(join(dir, "a.png"), Buffer.from([1, 2, 3]));
    expect(pngDataUri(join(dir, "a.png"))).toBe("data:image/png;base64,AQID");
  });
});

describe("sha256Json (the studio's sha256_json)", () => {
  it("hashes sorted keys with no spaces, so key order does not matter", () => {
    expect(sha256Json({ b: 1, a: [2, { d: 3, c: "é" }] })).toBe(sha256Json({ a: [2, { c: "é", d: 3 }], b: 1 }));
    // Python: hashlib.sha256(json.dumps({"a": 1}, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    expect(sha256Json({ a: 1 })).toBe("015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
  });
});

describe("createTask (the Worker path)", () => {
  it("creates only, with no retries on the POST, and never waits", async () => {
    const rw = fakeRunway([{ kind: "ok", output: ["https://x/1.mp4"], cost: 24 }]);
    const t = await createTask(rw, BODY);
    expect(t.id).toBe("task-1");
    expect(rw.creates[0]?.options).toEqual({ maxRetries: 0 });
    expect(rw.waits).toHaveLength(0);
  });
});

const CLIP = Buffer.from("fake mp4 bytes");

function paid(outcomes: Outcome[], download?: PaidCallDeps["download"]) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-rw-"));
  const err: string[] = [];
  const rw = fakeRunway(outcomes);
  const deps: PaidCallDeps = { runway: rw, log: join(cwd, "runs/runway-calls.jsonl"), cwd, err: (l) => err.push(l), download: download ?? downloadTo };
  const call: PaidCall = {
    label: "render:n001:wished:probe:0",
    body: BODY,
    est: 24,
    inputSha: "ab".repeat(32),
    out: "world/clips/n001-wished-probe-0.mp4",
    meta: { node: "n001", lane: "wished", kind: "probe", regen: 0 },
  };
  const rows = () => readFileSync(deps.log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
  return { cwd, err, rw, deps, call, rows };
}

describe("paidImageToVideo (the CLI path)", () => {
  it("writes pre, created and final with the studio's field names, and downloads at once", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24, estimated: 24 }]);
    const r = await paidImageToVideo(t.deps, t.call);
    expect(r).toMatchObject({ task_id: "task-1", cost_credits: 24, path: "world/clips/n001-wished-probe-0.mp4" });
    expect(readFileSync(join(t.cwd, r.path))).toEqual(CLIP);
    const [pre, created, final] = t.rows();
    expect(Object.keys(pre ?? {})).toEqual([
      "time", "event", "call_id", "label", "model", "endpoint", "input_seconds", "request_sha256",
      "input_sha256", "our_estimate", "seed", "meta", "out",
    ]);
    expect(Object.keys(created ?? {})).toEqual(["time", "event", "call_id", "task_id", "estimated_cost_credits"]);
    expect(Object.keys(final ?? {})).toEqual([
      "time", "event", "call_id", "task_id", "status", "cost_credits", "failure", "failure_code", "output_path", "output_paths",
    ]);
    expect(pre).toMatchObject({
      event: "pre", label: "render:n001:wished:probe:0", model: "gen4.5", endpoint: "/image_to_video",
      input_seconds: null, request_sha256: sha256Json(BODY), our_estimate: 24, seed: 7,
      meta: { node: "n001", lane: "wished", kind: "probe", regen: 0 }, out: "world/clips/n001-wished-probe-0.mp4",
    });
    expect(created).toMatchObject({ task_id: "task-1", estimated_cost_credits: 24 });
    expect(final).toMatchObject({
      task_id: "task-1", status: "SUCCEEDED", cost_credits: 24, failure: null, failure_code: null,
      output_path: "world/clips/n001-wished-probe-0.mp4", output_paths: ["world/clips/n001-wished-probe-0.mp4"],
    });
    expect(new Set(t.rows().map((x) => x.call_id)).size).toBe(1);
    expect(String(pre?.time)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("chains the wait on create(), with no retries on the POST and the 30-minute timeout", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24 }]);
    await paidImageToVideo(t.deps, t.call);
    expect(t.rw.creates).toHaveLength(1);
    expect(t.rw.creates[0]?.options).toEqual({ maxRetries: 0 });
    expect(t.rw.waits).toEqual([{ timeout: VIDEO_TIMEOUT_MS }]);
    expect(VIDEO_TIMEOUT_MS).toBe(1_800_000);
  });

  it("a failed task: one final row with the failure, exit 1, never resubmitted", async () => {
    const t = paid([{ kind: "failed", failure: "Input image flagged", failureCode: "SAFETY.INPUT.IMAGE", cost: 24 }]);
    const e = await paidImageToVideo(t.deps, t.call).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CallStopped);
    expect((e as CallStopped).code).toBe(1);
    expect(t.rw.creates).toHaveLength(1);
    const rows = t.rows();
    expect(rows.map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(rows[2]).toMatchObject({
      status: "FAILED", cost_credits: 24, failure: "Input image flagged", failure_code: "SAFETY.INPUT.IMAGE",
      output_path: null, output_paths: [],
    });
    expect(t.err.join("\n")).toContain("Not resubmitted.");
  });

  it("a cancelled task is logged the same way", async () => {
    const t = paid([{ kind: "cancelled", cost: 0 }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ event: "final", status: "CANCELLED", cost_credits: 0, failure: null });
  });

  it("a timeout writes the studio's timeout row and exits 4; the task is not cancelled", async () => {
    const t = paid([{ kind: "timeout" }]);
    let ms = 1_000_000;
    t.deps.clock = () => (ms += 900_250); // submit, then the wait ends 900.25 s later
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 4 });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "timeout"]);
    expect(t.rows()[2]).toMatchObject({ task_id: "task-1", waited_seconds: 900.25 });
    expect(t.err.join("\n")).toContain("NOT cancelled");
    expect(t.err.join("\n")).toContain("still running after 900.25s");
  });

  it("logs the real time waited, not the constant", async () => {
    const t = paid([{ kind: "timeout" }]);
    await paidImageToVideo(t.deps, t.call).catch(() => {});
    const waited = t.rows()[2]?.waited_seconds;
    expect(typeof waited).toBe("number");
    expect(waited).toBeLessThan(60);
  });

  it("a poll error exits 4 with a poll_error row", async () => {
    const t = paid([{ kind: "poll-error", error: new Error("socket hang up") }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 4 });
    expect(t.rows()[2]).toMatchObject({ event: "poll_error", task_id: "task-1", status: null });
  });

  it("a submit Runway refused logs submit_error with its status and exits 1", async () => {
    const t = paid([{ kind: "submit-error", error: new BadRequestError(400, { error: "bad ratio" }, "bad ratio", new Headers()) }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "submit_error"]);
    expect(t.rows()[1]).toMatchObject({ status: 400 });
    expect(t.rw.waits).toHaveLength(1); // the helper was chained once on the unawaited create(), never again
    expect(spentCredits(t.rows()).credits).toBe(0);
  });

  it("a 5xx or a lost connection on submit may have made a task: the estimate is held", async () => {
    for (const error of [
      new InternalServerError(502, undefined, "bad gateway", new Headers()),
      new APIConnectionError({ message: "Connection error." }),
    ]) {
      const t = paid([{ kind: "submit-error", error }]);
      await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
      expect(spentCredits(t.rows()).credits).toBe(24);
    }
    const t = paid([{ kind: "submit-error", error: new APIConnectionError({ message: "Connection error." }) }]);
    await paidImageToVideo(t.deps, t.call).catch(() => {});
    expect(t.err.join("\n")).toContain("check the dashboard before sending it again");
  });

  it("any 4xx outside the refused set (408, 409) is held and prints the same dashboard line", async () => {
    for (const status of [408, 409]) {
      const t = paid([{ kind: "submit-error", error: APIError.generate(status, { error: "x" }, "x", new Headers()) }]);
      await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
      expect(t.rows()[1]).toMatchObject({ event: "submit_error", status });
      expect(spentCredits(t.rows()).credits).toBe(24);
      expect(t.err.join("\n")).toContain("check the dashboard before sending it again");
    }
    const t = paid([{ kind: "submit-error", error: new BadRequestError(400, { error: "bad" }, "bad", new Headers()) }]);
    await paidImageToVideo(t.deps, t.call).catch(() => {});
    expect(t.err.join("\n")).not.toContain("check the dashboard");
  });

  it("a failed download keeps the paid row with download_error and the task id, and exits 1", async () => {
    const t = paid([{ kind: "ok", output: ["https://example.invalid/x.mp4"], cost: 24 }], async () => {
      throw new Error("HTTP 403");
    });
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ event: "final", status: "SUCCEEDED", cost_credits: 24, output_path: null, download_error: "HTTP 403" });
    expect(t.err.join("\n")).toContain(`${RUNWAY_SH} fetch --task task-1 --out ${join(t.cwd, "world/clips/n001-wished-probe-0.mp4")} --log ${t.deps.log}`);
  });

  it("a success with no output URL is a failed download", async () => {
    const t = paid([{ kind: "ok", output: [], cost: 24 }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ download_error: "no output URL" });
  });

  it("notes an API estimate well above ours", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24, estimated: 120 }]);
    await paidImageToVideo(t.deps, t.call);
    expect(t.err.join("\n")).toContain("the API's estimatedCost is 120 credits, well above our 24");
  });
});

describe("downloadTo", () => {
  it("refuses to replace a file that is already there, and leaves no .part", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const dest = join(dir, "a.mp4");
    writeFileSync(dest, "paid bytes");
    await expect(downloadTo(dataUrl(CLIP), dest)).rejects.toThrow("already exists");
    expect(readFileSync(dest, "utf8")).toBe("paid bytes");
    expect(existsSync(`${dest}.part`)).toBe(false);
  });

  it("refuses when the file appears between the check and the link (EEXIST), and keeps the racing file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const dest = join(dir, "a.mp4");
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      writeFileSync(dest, "another writer"); // lands while the download is in flight
      return new Response(CLIP);
    });
    try {
      await expect(downloadTo("https://cdn.invalid/a.mp4", dest)).rejects.toThrow("already exists");
    } finally {
      spy.mockRestore();
    }
    expect(readFileSync(dest, "utf8")).toBe("another writer");
    expect(existsSync(`${dest}.part`)).toBe(false);
  });

  it("on any other link error keeps the paid bytes in .part and names it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const dest = join(dir, "a.mp4");
    const eperm = () => {
      throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
    };
    await expect(downloadTo(dataUrl(CLIP), dest, eperm)).rejects.toThrow(`${dest}.part`);
    expect(readFileSync(`${dest}.part`)).toEqual(CLIP);
    expect(existsSync(dest)).toBe(false);
  });

  it("writes the bytes and leaves no .part file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const dest = join(dir, "clips/a.mp4");
    await downloadTo(dataUrl(CLIP), dest);
    expect(readFileSync(dest)).toEqual(CLIP);
    await expect(downloadTo("data:video/mp4;base64,", join(dir, "b.mp4"))).rejects.toThrow("empty body");
  });
});

describe("the real SDK client, with a mocked fetch (no network)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  type Sent = { method: string; url: string };
  function mockFetch(answer: (req: Sent) => Response): { fetch: typeof fetch; sent: Sent[] } {
    const sent: Sent[] = [];
    const f = (async (input: string | URL | Request, init?: RequestInit) => {
      const req = { method: String(init?.method ?? "GET"), url: String(input) };
      sent.push(req);
      return answer(req);
    }) as typeof fetch;
    return { fetch: f, sent };
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const sdk = (f: typeof fetch) => runwaySdk({ apiKey: "test", baseURL: "https://runway.invalid", fetch: f });

  it("createTask makes exactly one POST on a 502 and on a 408 (maxRetries 0), never a retry", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    for (const status of [502, 408]) {
      const m = mockFetch(() => json(status, { error: "try later" }));
      const p = createTask(sdk(m.fetch), BODY).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(60_000); // room for any retry backoff the SDK might schedule
      const e = await p;
      expect(e).toBeInstanceOf(APIError);
      expect((e as APIError).status).toBe(status);
      expect(m.sent).toEqual([{ method: "POST", url: "https://runway.invalid/v1/image_to_video" }]);
    }
  });

  it("paidImageToVideo on a 502: one POST, nothing else, even after the wait helper's timer runs", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const m = mockFetch(() => json(502, { error: "bad gateway" }));
    const t = paid([]);
    t.deps.runway = sdk(m.fetch);
    const p = paidImageToVideo(t.deps, t.call).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await p).toMatchObject({ code: 1 });
    expect(m.sent.map((s) => s.method)).toEqual(["POST"]);
    expect(t.rows()[1]).toMatchObject({ event: "submit_error", status: 502 });
    expect(spentCredits(t.rows()).credits).toBe(24);
  });

  it("a success is one POST, then GETs only (the SDK's waitForTaskOutput)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let polls = 0;
    const m = mockFetch((req) => {
      if (req.method === "POST") return json(200, { id: "task-sdk", estimatedCost: { credits: 24 } });
      polls += 1;
      return polls < 2
        ? json(200, { id: "task-sdk", status: "RUNNING", createdAt: "2026-11-02T10:00:00.000Z", progress: 0.5 })
        : json(200, { id: "task-sdk", status: "SUCCEEDED", createdAt: "2026-11-02T10:00:00.000Z", output: ["https://cdn.invalid/x.mp4"], cost: { credits: 24 } });
    });
    const fetched: string[] = [];
    const t = paid([], async (url) => {
      fetched.push(url);
    });
    t.deps.runway = sdk(m.fetch);
    const p = paidImageToVideo(t.deps, t.call);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await p).toMatchObject({ task_id: "task-sdk", cost_credits: 24 });
    expect(m.sent[0]).toEqual({ method: "POST", url: "https://runway.invalid/v1/image_to_video" });
    expect(m.sent.slice(1).map((s) => s.method)).toEqual(["GET", "GET"]);
    expect(m.sent.slice(1).every((s) => s.url === "https://runway.invalid/v1/tasks/task-sdk")).toBe(true);
    expect(fetched).toEqual(["https://cdn.invalid/x.mp4"]);
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
  });
});

describe("the API the Worker calls", () => {
  it("is the base URL and version the pinned SDK sends", async () => {
    const { RUNWAY_API_BASE, RUNWAY_API_VERSION } = await import("../src/runway.ts");
    const { default: RunwayML } = await import("@runwayml/sdk");
    const sdk = new RunwayML({ apiKey: "test", baseURL: null });
    expect([sdk.baseURL, sdk.runwayVersion]).toEqual([RUNWAY_API_BASE, RUNWAY_API_VERSION]);
  });
});
