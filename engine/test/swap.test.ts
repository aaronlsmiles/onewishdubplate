import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GENESIS_FRAME_LINE, HOUSE_RULES } from "../src/laws.ts";
import { P62_HARD_STOP_CREDITS, P62_SPEND_LOG, SwapStrings, checkStrings, clipHistory, pngSize, registerHits, swapClipPath, swapLastFramePath } from "../src/swap.ts";
import type { SpendRow } from "../src/runway.ts";
import { BANNED } from "./fixtures.ts";

const FIX = fileURLToPath(new URL("./fixtures/swap-strings.json", import.meta.url));

describe("registerHits", () => {
  it("finds the register words and their forms, whole words only", () => {
    expect(registerHits("An ink line drawing of a yard")).toEqual(["ink", "line", "drawing"]);
    expect(registerHits("Power LINES, a photograph, sketchy hatching, painted sheds")).toEqual(["lines", "photograph", "sketchy", "hatching", "painted"]);
    expect(registerHits("inking, linework, line-art, photoreal, crosshatched")).toEqual(["inking", "linework", "line", "photoreal", "crosshatched"]);
    expect(registerHits("A pink sky, a lineman's van, a blinking lamp, a paint tin")).toEqual([]);
  });
  it("flags P02's own strings, so the swap has to replace them", () => {
    expect(registerHits(GENESIS_FRAME_LINE).length).toBeGreaterThan(0);
    expect(registerHits(HOUSE_RULES[0]!).length).toBeGreaterThan(0);
  });
});

describe("SwapStrings and checkStrings", () => {
  const good = JSON.parse(readFileSync(FIX, "utf8"));
  it("the fixture parses and is clean", () => {
    expect(checkStrings(SwapStrings.parse(good), BANNED)).toEqual([]);
  });
  it("needs all four strings and nothing else", () => {
    expect(() => SwapStrings.parse({ ...good, house_rules: { 1: "a", 4: "b" } })).toThrow();
    expect(() => SwapStrings.parse({ ...good, extra: 1 })).toThrow();
    expect(() => SwapStrings.parse({ ...good, genesis_caption: " " })).toThrow();
  });
  it("reports a banned word by field, as a count only, never the word", () => {
    const bad = SwapStrings.parse({ ...good, genesis_caption: "A yard with a zebrafoo.", house_rules: { ...good.house_rules, 6: "show the quuxbar and the quuxbaz" } });
    const hits = checkStrings(bad, BANNED);
    expect(hits.map((h) => [h.field, h.kind])).toEqual([
      ["genesis_caption", "banned"],
      ["house_rules.6", "banned"],
    ]);
    expect(JSON.stringify(hits).toLowerCase()).not.toContain("zebrafoo");
    expect(JSON.stringify(hits).toLowerCase()).not.toContain("quux");
    expect(hits[0]?.words).toEqual(["[banned]"]);
  });
  it("reports register words by field", () => {
    const bad = SwapStrings.parse({ ...good, genesis_caption: "An ink yard.", house_rules: { ...good.house_rules, 4: "the drawing shown" } });
    expect(checkStrings(bad, BANNED)).toEqual([
      { field: "genesis_caption", kind: "register", words: ["ink"] },
      { field: "house_rules.4", kind: "register", words: ["drawing"] },
    ]);
  });
});

describe("paths and constants", () => {
  it("P62 has its own log and stop", () => {
    expect(P62_SPEND_LOG).toBe("p62/runs/runway-calls.jsonl");
    expect(P62_HARD_STOP_CREDITS).toBe(4300);
  });
  it("clip paths", () => {
    expect(swapClipPath("Hd", "s01", 12)).toBe("p62/runs/clips/Hd/s01-seed12.mp4");
    expect(swapLastFramePath("L′", "s10", 3)).toBe("p62/runs/clips/L′/s10-seed3-last.png");
  });
  it("refuses ids that could leave the folder", () => {
    for (const bad of ["../x", "a/b", "", ".", "Hd.mp4"]) expect(() => swapClipPath(bad, "s01", 1)).toThrow();
    expect(() => swapClipPath("Hd", "s01/..", 1)).toThrow();
    expect(() => swapClipPath("Hd", "s01", -1)).toThrow();
    expect(() => swapClipPath("Hd", "s01", 1.5)).toThrow();
  });
});

describe("pngSize", () => {
  it("reads the IHDR size", () => {
    const genesis = readFileSync(fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url)));
    expect(pngSize(genesis)).toEqual({ width: 1280, height: 720 });
  });
  it("refuses a non-PNG", () => {
    expect(() => pngSize(Buffer.from("not a png at all, not at all"))).toThrow(/not a PNG/);
  });
});

describe("clipHistory", () => {
  const OUT = "p62/runs/clips/L/s01-seed7.mp4";
  const writes = (r: SpendRow) => r.out === OUT || r.output_path === OUT;
  const pre = (id = "c1"): SpendRow => ({ event: "pre", call_id: id, our_estimate: 36, out: OUT });
  const created = (id = "c1"): SpendRow => ({ event: "created", call_id: id, task_id: `t-${id}`, estimated_cost_credits: 36 });
  const submitError = (status: number, id = "c1"): SpendRow => ({ event: "submit_error", call_id: id, status, error: "x" });
  const final = (status: string, over: SpendRow = {}, id = "c1"): SpendRow => ({
    event: "final", call_id: id, task_id: `t-${id}`, status, cost_credits: 36, failure: null, failure_code: null, output_path: null, output_paths: [], ...over,
  });
  const only = (rows: SpendRow[]) => {
    const h = clipHistory(rows, writes);
    expect(h.calls).toHaveLength(1);
    return h.calls[0]!;
  };

  it.each([400, 401, 403, 404, 413, 422, 429])("a refused submit (HTTP %i) with no created row plainly failed", (status) => {
    const c = only([pre(), submitError(status)]);
    expect(c.failed).toBe(true);
    expect(c.ended).toContain(`HTTP ${status}`);
  });

  it("a FAILED or CANCELLED task with no output plainly failed, and says why", () => {
    const f = only([pre(), created(), final("FAILED", { failure_code: "INTERNAL.BAD_OUTPUT.CODE01", failure: "bad" })]);
    expect(f.failed).toBe(true);
    expect(f.ended).toContain("FAILED");
    expect(f.ended).toContain("INTERNAL.BAD_OUTPUT.CODE01");
    const c = only([pre(), created(), final("CANCELLED")]);
    expect(c.failed).toBe(true);
    expect(c.ended).toContain("CANCELLED");
  });

  it.each([
    ["a pre row alone", [pre()]],
    ["a connection error (status 0)", [pre(), submitError(0)]],
    ["a 500 on submit", [pre(), submitError(500)]],
    ["a 408 on submit", [pre(), submitError(408)]],
    ["a created row with no final", [pre(), created()]],
    ["a timeout", [pre(), created(), { event: "timeout", call_id: "c1", task_id: "t-c1", waited_seconds: 1800 }]],
    ["a poll error", [pre(), created(), { event: "poll_error", call_id: "c1", task_id: "t-c1", status: null, error: "x" }]],
    ["a SUCCEEDED final whose download failed", [pre(), created(), final("SUCCEEDED", { download_error: "x" })]],
    ["a FAILED final that still names an output", [pre(), created(), final("FAILED", { output_path: OUT })]],
    ["a refused submit beside a created row", [pre(), submitError(429), created()]],
    ["a refused submit beside a FAILED final", [pre(), submitError(429), final("FAILED")]],
  ] as [string, SpendRow[]][])("%s is not plainly failed", (_name, rows) => {
    expect(only(rows).failed).toBe(false);
  });

  it("a 400 saying the account has not enough credits is a balance refusal: plainly failed, and marked so", () => {
    const row: SpendRow = { event: "submit_error", call_id: "c1", status: 400, error: '400 {"error":"You do not have enough credits to run this task.","docUrl":"https://docs.dev.runwayml.com/api"}' };
    const c = only([pre(), row]);
    expect(c.failed).toBe(true);
    expect(c.balance).toBe(true);
    expect(c.ended).toContain("not enough credits");
  });

  it.each([
    ["a 400 about something else", [pre(), submitError(400)]],
    ["a 429 that mentions credits", [pre(), { event: "submit_error", call_id: "c1", status: 429, error: "You do not have enough credits to run this task." }]],
    ["a balance 400 beside a created row", [pre(), { event: "submit_error", call_id: "c1", status: 400, error: "You do not have enough credits to run this task." }, created()]],
    ["a FAILED task", [pre(), created(), final("FAILED")]],
  ] as [string, SpendRow[]][])("%s is not a balance refusal", (_name, rows) => {
    expect(only(rows).balance).toBe(false);
  });

  it("groups rows by call, ignores other clips' calls, and keeps the calls in log order", () => {
    const other: SpendRow = { event: "pre", call_id: "z", our_estimate: 36, out: "p62/runs/clips/L/s02-seed7.mp4" };
    const h = clipHistory([pre("a"), other, submitError(429, "a"), { ...submitError(500, "z") }, pre("b"), created("b"), final("FAILED", {}, "b")], writes);
    expect(h.calls.map((c) => [c.call_id, c.failed])).toEqual([["a", true], ["b", true]]);
    expect(h.stray).toEqual([]);
  });

  it("reports a row that writes the clip with no pre row of its own (an engine fetch) as stray", () => {
    const fetched: SpendRow = { event: "fetch", task_id: "t9", output_path: OUT };
    const h = clipHistory([pre(), submitError(429), fetched], writes);
    expect(h.calls).toHaveLength(1);
    expect(h.stray).toEqual([fetched]);
  });
});
