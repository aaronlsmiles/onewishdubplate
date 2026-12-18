import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { ArbiterClient } from "../src/arbiter.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { GENESIS_FRAME_LINE, HOUSE_RULES } from "../src/laws.ts";
import { downloadTo } from "../src/runway-node.ts";
import { echoClient, responseFixture, userText } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { FakeRunway, Outcome } from "./fake-runway.ts";
import { BANNED, clock } from "./fixtures.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));
const STRINGS = fileURLToPath(new URL("./fixtures/swap-strings.json", import.meta.url));
const ASK = ["swap", "ask", "seeds.yaml", "--strings", "strings.json"];
const GENESIS = fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url));
const CLIP = readFileSync(fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url)));
const OK = (cost = 36): Outcome => ({ kind: "ok", output: [dataUrl(CLIP)], cost, estimated: cost });
const IDS = ["s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08", "s09", "s10"];

function setup(client: FakeClient = echoClient(), outcomes: Outcome[] = []) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-swap-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  copyFileSync(STRINGS, join(cwd, "strings.json"));
  const rw: FakeRunway = fakeRunway(outcomes);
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
    runway: () => rw,
    download: (url, dest) => downloadTo(url, dest),
  };
  const answers = () => JSON.parse(readFileSync(join(cwd, "p62/runs/swap/swap-answers.json"), "utf8")) as Answers;
  return { cwd, out, err, deps, client, rw, answers };
}

interface Answers {
  version: number;
  strings_sha256: string;
  seeds_sha256: string;
  arbiter_model: string;
  answers: { seed: string; verdict: string; grant_prompt: string; price_prompt: string; register_hits: { grant_prompt: string[]; price_prompt: string[] } }[];
  failed: { seed: string; error: string }[];
}

const systemOf = (call: { system?: unknown }) => (call.system as { text: string }[])[0]!.text;

describe("swap ask", () => {
  it("asks each wish on its own empty world, with the four strings", async () => {
    const { deps, client, cwd, answers } = setup();
    expect(await main([...ASK, "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(10);
    const caption = JSON.parse(readFileSync(join(cwd, "strings.json"), "utf8")).genesis_caption;
    for (const call of client.calls) {
      const text = userText(call);
      expect(text).toContain(`\nFrame: ${caption}\n`);
      expect(text).toContain("Standing grants:\n(none)");
      expect(text).toContain("Ledger: wishes 0, standing charges 0, charge-wishes 0, credits 0");
      const sys = systemOf(call);
      expect(sys).toContain("- Write in the world the frame description gives");
      expect(text).not.toContain(GENESIS_FRAME_LINE);
      expect(sys).not.toContain(HOUSE_RULES[0]!);
      expect(sys).not.toContain(HOUSE_RULES[3]!);
      expect(sys).not.toContain(HOUSE_RULES[5]!);
      expect(sys).toContain(HOUSE_RULES[1]!); // the other rules stay
    }
    const file = answers();
    expect(file.answers.map((a) => a.seed)).toEqual(IDS);
    expect(file.failed).toEqual([]);
    expect(file.version).toBe(1);
    expect(file.arbiter_model).toBe("claude-opus-5-5");
    expect(file.strings_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(file.seeds_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false); // never writes a world
    expect(readFileSync(join(cwd, "p62/runs/swap/arbiter-calls.jsonl"), "utf8")).toContain('"label":"swap:s01"');
    expect(readFileSync(join(cwd, "p62/runs/swap/swap-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(10);
  });

  it("records the hashes of the strings and the seeds file", async () => {
    const { deps, cwd, answers } = setup();
    await main([...ASK, "--yes"], deps);
    const { createHash } = await import("node:crypto");
    const sha = (f: string) => createHash("sha256").update(readFileSync(join(cwd, f))).digest("hex");
    expect(answers().strings_sha256).toBe(sha("strings.json"));
    expect(answers().seeds_sha256).toBe(sha("seeds.yaml"));
  });

  it("--only asks just those wishes", async () => {
    const { deps, client, answers } = setup();
    expect(await main([...ASK, "--only", "s06,s09", "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(2);
    expect(answers().answers.map((a) => a.seed)).toEqual(["s06", "s09"]);
  });

  it("prints the cost line and refuses without --yes (exit 3), no call, nothing written", async () => {
    const { deps, client, cwd, out } = setup();
    expect(await main(ASK, deps)).toBe(3);
    expect(out[0]).toContain("swap ask: 10 arbiter calls");
    expect(out[0]).toContain("worst case 20 calls");
    expect(client.calls).toHaveLength(0);
    expect(existsSync(join(cwd, "p62"))).toBe(false);
  });

  it("refuses strings with a register word, before any call (exit 3)", async () => {
    const { deps, client, cwd, err } = setup();
    const s = JSON.parse(readFileSync(join(cwd, "strings.json"), "utf8"));
    s.genesis_caption = "An ink yard.";
    writeFileSync(join(cwd, "strings.json"), JSON.stringify(s));
    expect(await main([...ASK, "--yes"], deps)).toBe(3);
    expect(client.calls).toHaveLength(0);
    expect(err.join("\n")).toContain("genesis_caption");
    expect(err.join("\n")).toContain("ink");
    expect(existsSync(join(cwd, "p62"))).toBe(false);
  });

  it("refuses a strings file that does not parse (exit 2)", async () => {
    const { deps, client, cwd } = setup();
    writeFileSync(join(cwd, "strings.json"), JSON.stringify({ version: 1, genesis_caption: "A yard." }));
    expect(await main([...ASK, "--yes"], deps)).toBe(2);
    writeFileSync(join(cwd, "strings.json"), "not json");
    expect(await main([...ASK, "--yes"], deps)).toBe(2);
    expect(client.calls).toHaveLength(0);
  });

  it("needs --strings (exit 2)", async () => {
    const { deps, client } = setup();
    expect(await main(["swap", "ask", "seeds.yaml", "--yes"], deps)).toBe(2);
    expect(client.calls).toHaveLength(0);
  });

  it("refuses to overwrite an earlier swap-answers.json (exit 3), no call", async () => {
    const { deps, client, cwd, err } = setup();
    mkdirSync(join(cwd, "p62/runs/swap"), { recursive: true });
    writeFileSync(join(cwd, "p62/runs/swap/swap-answers.json"), "{}\n");
    expect(await main([...ASK, "--yes"], deps)).toBe(3);
    expect(client.calls).toHaveLength(0);
    expect(err.join("\n")).toContain("--out");
    expect(readFileSync(join(cwd, "p62/runs/swap/swap-answers.json"), "utf8")).toBe("{}\n");
  });

  it("a second run goes to a new --out", async () => {
    const { deps, cwd } = setup();
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(0);
    expect(await main([...ASK, "--only", "s01", "--out", "p62/runs/swap2", "--yes"], deps)).toBe(0);
    expect(existsSync(join(cwd, "p62/runs/swap2/swap-answers.json"))).toBe(true);
  });

  it("a declined wish is recorded in failed and the run goes on", async () => {
    const echo = echoClient();
    let n = 0;
    const refusal = responseFixture("response-refusal");
    const client: FakeClient = { calls: echo.calls, create: async (p) => (n++ === 2 ? refusal : echo.create(p)) };
    const { deps, answers, out } = setup(client);
    expect(await main([...ASK, "--yes"], deps)).toBe(0);
    const file = answers();
    expect(file.answers.map((a) => a.seed)).toEqual(IDS.filter((id) => id !== "s03"));
    expect(file.failed).toHaveLength(1);
    expect(file.failed[0]?.seed).toBe("s03");
    expect(file.failed[0]?.error).toContain("arbiter declined");
    expect(out.join("\n")).toContain("s03 failed");
  });

  it("an error that is not the wish's stops the run (exit 1) and still writes what was paid for", async () => {
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient & { calls: FakeClient["calls"] } = {
      calls: echo.calls,
      create: async (p) => {
        if (++n === 4) throw new Error("a bug");
        return echo.create(p);
      },
    };
    const { deps, answers, err } = setup(client);
    expect(await main([...ASK, "--yes"], deps)).toBe(1);
    const file = answers();
    expect(file.answers.map((a) => a.seed)).toEqual(["s01", "s02", "s03"]);
    expect(file.failed.map((f) => f.seed)).toEqual(["s04"]);
    expect(err.join("\n")).toContain("stopped at s04");
  });

  it("an unknown --only id is a usage error (exit 2), no call", async () => {
    const { deps, client, err } = setup();
    expect(await main([...ASK, "--only", "s01,s99", "--yes"], deps)).toBe(2);
    expect(err.join("\n")).toContain("s99");
    expect(client.calls).toHaveLength(0);
  });

  it("reports register words in the answers without refusing", async () => {
    const { deps, answers, out } = setup();
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(0);
    const a = answers().answers[0]!;
    expect(a.register_hits.grant_prompt).toEqual(["ink"]);
    expect(a.register_hits.price_prompt).toEqual(["lines"]);
    expect(out.join("\n")).toContain("s01 accrete; price prompt register words: lines");
    expect(out.join("\n")).toContain("1 of 1 price prompts carry register words");
  });

  it("says so when a price prompt is clean", async () => {
    const echo = echoClient();
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        const res = await echo.create(p);
        const body = JSON.parse(res.content.find((b) => b.type === "text")!.text!);
        body.price.prompt = "The grey wash of the sky loosens and runs down in streaks with the rain; the camera holds still. No text on screen.";
        return { ...res, content: [{ type: "text", text: JSON.stringify(body) }] };
      },
    };
    const { deps, out } = setup(client);
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(0);
    expect(out.join("\n")).toContain("s01 accrete; price prompt register words: none");
  });

  it("refuses a caption that holds a banned word without printing it (exit 3), no call", async () => {
    const { deps, client, cwd, err } = setup();
    const s = JSON.parse(readFileSync(join(cwd, "strings.json"), "utf8"));
    s.genesis_caption = "A yard with a zebrafoo on the track.";
    writeFileSync(join(cwd, "strings.json"), JSON.stringify(s));
    expect(await main([...ASK, "--yes"], deps)).toBe(3);
    expect(client.calls).toHaveLength(0);
    expect(err.join("\n")).toContain("genesis_caption");
    expect(err.join("\n").toLowerCase()).not.toContain("zebrafoo");
    expect(existsSync(join(cwd, "p62"))).toBe(false);
  });

  it("a banned word in an answer reaches none of the files or lines swap ask writes", async () => {
    const echo = echoClient();
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        const res = await echo.create(p);
        const body = JSON.parse(res.content.find((b) => b.type === "text")!.text!);
        body.grant.prompt = `${body.grant.prompt} A zebrafoo stands by the track.`;
        body.reasoning = "The zebrafoo is in the yard.";
        return { ...res, content: [{ type: "text", text: JSON.stringify(body) }] };
      },
    };
    const { deps, cwd, out, err, answers } = setup(client);
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(0);
    expect(answers().answers).toHaveLength(0);
    expect(answers().failed).toHaveLength(1);
    for (const f of ["swap-answers.json", "swap-answers.jsonl", "arbiter-calls.jsonl"]) {
      expect(readFileSync(join(cwd, "p62/runs/swap", f), "utf8").toLowerCase()).not.toContain("zebrafoo");
    }
    expect(answers().failed[0]?.error.toLowerCase()).not.toContain("zebrafoo");
    expect([...out, ...err].join("\n").toLowerCase()).not.toContain("zebrafoo");
    expect(readFileSync(join(cwd, "p62/runs/swap/swap-answers.jsonl"), "utf8")).toContain("withheld");
  });

  it("a malformed strings file's own text is not echoed when it holds a banned word", async () => {
    const { deps, cwd, err } = setup();
    writeFileSync(join(cwd, "strings.json"), '{"version": 1, zebrafoo');
    expect(await main([...ASK, "--yes"], deps)).toBe(2);
    expect(err.join("\n").toLowerCase()).not.toContain("zebrafoo");
  });

  it("refuses an --out outside p62/ (exit 2), no call, nothing written", async () => {
    const { deps, client, cwd } = setup();
    for (const out of ["runs", "../elsewhere", "/tmp/swap-out", "p62/../runs"]) {
      expect(await main([...ASK, "--out", out, "--yes"], deps)).toBe(2);
    }
    expect(client.calls).toHaveLength(0);
    expect(existsSync(join(cwd, "runs"))).toBe(false);
    expect(await main([...ASK, "--only", "s01", "--out", "p62/runs/swap3", "--yes"], deps)).toBe(0);
  });

  it("does not overwrite swap-answers.json that appears during the run (exit 3), naming the file", async () => {
    const echo = echoClient();
    let dir = "";
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "swap-answers.json"), "{}\n");
        return echo.create(p);
      },
    };
    const { deps, cwd, err } = setup(client);
    dir = join(cwd, "p62/runs/swap");
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(3);
    expect(readFileSync(join(dir, "swap-answers.json"), "utf8")).toBe("{}\n");
    expect(err.join("\n")).toContain("swap-answers.json");
    expect(err.join("\n")).toContain("swap-answers.jsonl"); // where the answers already paid for are
  });

  it("an invalid first answer is re-called with the caption and the replaced rules in both calls", async () => {
    const echo = echoClient();
    let n = 0;
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        const res = await echo.create(p);
        if (++n > 1) return res;
        const body = JSON.parse(res.content.find((b) => b.type === "text")!.text!);
        body.price.prompt = "The sky thins to bare paper.";
        return { ...res, content: [{ type: "text", text: JSON.stringify(body) }] };
      },
    };
    const { deps, cwd, answers } = setup(client);
    expect(await main([...ASK, "--only", "s01", "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(2);
    const caption = JSON.parse(readFileSync(join(cwd, "strings.json"), "utf8")).genesis_caption;
    for (const call of client.calls) {
      expect(userText(call)).toContain(`\nFrame: ${caption}\n`);
      expect(userText(call)).not.toContain(GENESIS_FRAME_LINE);
      const sys = systemOf(call);
      expect(sys).toContain("- Write in the world the frame description gives");
      for (const i of [0, 3, 5]) expect(sys).not.toContain(HOUSE_RULES[i]!);
    }
    expect(userText(client.calls[1]!)).toContain("Your previous answer broke these rules");
    expect(answers().answers).toHaveLength(1);
  });

  it("leaves a usage error for an unknown subcommand", async () => {
    const { deps } = setup();
    expect(await main(["swap", "nope"], deps)).toBe(2);
  });
});

const PRICE = {
  s01: "The grey wash of the sky loosens and runs down in streaks with the rain; the camera holds still. No text on screen.",
  s02: "The river darkens and the buildings lean toward the water; the camera holds still. No text on screen.",
};

/** What swap ask wrote, reduced to what swap render reads: two answers, by hand. */
function writeAnswers(cwd: string, over: Partial<Record<keyof typeof PRICE, string>> = {}): string {
  mkdirSync(join(cwd, "p62/runs/swap"), { recursive: true });
  const path = "p62/runs/swap/swap-answers.json";
  const answers = (Object.keys(PRICE) as (keyof typeof PRICE)[]).map((id) => ({ seed: id, price_prompt: over[id] ?? PRICE[id], grant_prompt: "x" }));
  writeFileSync(join(cwd, path), `${JSON.stringify({ version: 1, answers, failed: [] }, null, 2)}\n`);
  return path;
}

/** A real 1280 x 720 PNG that is not the genesis one. */
function otherFrame(path: string): void {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x445566:s=1280x720", "-frames:v", "1", path]);
}

/** A PNG header that says 1344 x 768: pngSize reads only IHDR. */
function wrongSizePng(path: string): void {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "latin1");
  ihdr.writeUInt32BE(1344, 8);
  ihdr.writeUInt32BE(768, 12);
  ihdr.writeUInt8(8, 16);
  ihdr.writeUInt8(2, 17);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(12)]);
  writeFileSync(path, png);
}

function renderSetup(outcomes: Outcome[] = [OK()]) {
  const t = setup(echoClient(), outcomes);
  mkdirSync(join(t.cwd, "frames"));
  copyFileSync(GENESIS, join(t.cwd, "frames/L.png"));
  otherFrame(join(t.cwd, "frames/Hd.png"));
  const answers = writeAnswers(t.cwd);
  const args = (arm = "L", wish = "s01", seed = 7, frame = `frames/${arm}.png`) => [
    "swap", "render", "--answers", answers, "--wish", wish, "--arm", arm, "--frame", frame, "--seed", String(seed),
  ];
  const log = (path = "p62/runs/runway-calls.jsonl") =>
    existsSync(join(t.cwd, path)) ? readFileSync(join(t.cwd, path), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>) : [];
  return { ...t, answers, args, log };
}

/** A spend log whose billed credits are `credits`: one finished call. */
function spendLog(cwd: string, path: string, credits: number): void {
  mkdirSync(join(cwd, path, ".."), { recursive: true });
  const pre = { event: "pre", call_id: "old", our_estimate: credits, out: "elsewhere.mp4" };
  const final = { event: "final", call_id: "old", status: "SUCCEEDED", cost_credits: credits };
  writeFileSync(join(cwd, path), `${JSON.stringify(pre)}\n${JSON.stringify(final)}\n`);
}

describe("swap render", () => {
  it("renders the price prompt from the given frame at the given seed, on P62's log", async () => {
    const t = renderSetup();
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates).toHaveLength(1);
    const body = t.rw.creates[0]!.body;
    expect(body.model).toBe("gen4.5");
    expect(body.duration).toBe(3);
    expect(body.seed).toBe(7);
    expect(body.promptText).toBe(PRICE.s01);
    expect(body.promptImage.startsWith("data:image/png;base64,")).toBe(true);
    expect(body.promptImage).toContain(readFileSync(join(t.cwd, "frames/L.png")).toString("base64"));
    expect(t.rw.creates[0]!.options).toEqual({ maxRetries: 0 });
    expect(existsSync(join(t.cwd, "p62/runs/clips/L/s01-seed7.mp4"))).toBe(true);
    expect(existsSync(join(t.cwd, "p62/runs/clips/L/s01-seed7-last.png"))).toBe(true);
    const rows = t.log();
    expect(rows.map((r) => r.event)).toEqual(["pre", "created", "final"]);
    const pre = rows[0] as { label: string; out: string; meta: Record<string, unknown>; input_sha256: string };
    expect(pre.label).toBe("swap:L:s01:7");
    expect(pre.out).toBe("p62/runs/clips/L/s01-seed7.mp4");
    expect(pre.meta).toMatchObject({ kind: "swap", arm: "L", wish: "s01", seed: 7, frame_in: "frames/L.png" });
    expect(pre.meta.frame_sha256).toBe(pre.input_sha256);
    for (const k of ["frame_sha256", "answers_sha256", "prompt_sha256"]) expect(pre.meta[k]).toMatch(/^[0-9a-f]{64}$/);
    expect(existsSync(join(t.cwd, "runs/runway-calls.jsonl"))).toBe(false); // P02's log is never touched
    expect(existsSync(join(t.cwd, "world/world.json"))).toBe(false);
    expect(t.out.join("\n")).toContain("P62 spent 36 of 4300");
    expect(t.out.join("\n")).toContain("p62/runs/clips/L/s01-seed7.mp4");
  });

  it("the same answer from two arms differs only in the image", async () => {
    const t = renderSetup([OK(), OK()]);
    expect(await main([...t.args("L"), "--yes"], t.deps)).toBe(0);
    expect(await main([...t.args("Hd"), "--yes"], t.deps)).toBe(0);
    const [a, b] = [t.rw.creates[0]!.body, t.rw.creates[1]!.body];
    expect({ ...a, promptImage: "" }).toEqual({ ...b, promptImage: "" });
    expect(a.promptImage).not.toBe(b.promptImage);
    expect(existsSync(join(t.cwd, "p62/runs/clips/Hd/s01-seed7.mp4"))).toBe(true);
    expect(t.log().filter((r) => r.event === "final")).toHaveLength(2);
  });

  it("a different seed or wish is a different clip", async () => {
    const t = renderSetup([OK(), OK()]);
    expect(await main([...t.args("L", "s01", 7), "--yes"], t.deps)).toBe(0);
    expect(await main([...t.args("L", "s02", 8), "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates[1]!.body.promptText).toBe(PRICE.s02);
    expect(t.rw.creates[1]!.body.seed).toBe(8);
  });

  it("refuses a frame that is not 1280 x 720 (exit 3), no call", async () => {
    const t = renderSetup();
    wrongSizePng(join(t.cwd, "frames/Big.png"));
    expect(await main([...t.args("L", "s01", 7, "frames/Big.png"), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("1344x768");
    expect(t.err.join("\n")).toContain("pinned genesis crop");
    expect(t.rw.creates).toHaveLength(0);
    expect(t.log()).toEqual([]);
  });

  it("refuses a frame that is not a PNG (exit 3), and a missing frame (exit 1), no call", async () => {
    const t = renderSetup();
    writeFileSync(join(t.cwd, "frames/x.png"), "not a png at all, not at all, no");
    expect(await main([...t.args("L", "s01", 7, "frames/x.png"), "--yes"], t.deps)).toBe(3);
    expect(await main([...t.args("L", "s01", 7, "frames/none.png"), "--yes"], t.deps)).toBe(1);
    expect(t.rw.creates).toHaveLength(0);
  });

  it("refuses a prompt with a register word (exit 3), naming it, no call", async () => {
    const t = renderSetup();
    writeAnswers(t.cwd, { s01: "The ink lines of the yard hold still; the camera holds still. No text on screen." });
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("ink, lines");
    expect(t.rw.creates).toHaveLength(0);
    expect(t.log()).toEqual([]);
  });

  it("refuses a prompt with a banned word without printing it (exit 3), no call", async () => {
    const t = renderSetup();
    const banned = "zebrafoo"; // the dummy list in fixtures/banned.txt
    writeAnswers(t.cwd, { s01: `The yard holds still near the ${banned}; the camera holds still. No text on screen.` });
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).not.toContain(banned);
    expect(t.rw.creates).toHaveLength(0);
  });

  it("refuses when the clip is already on disk (exit 3), no call", async () => {
    const t = renderSetup();
    mkdirSync(join(t.cwd, "p62/runs/clips/L"), { recursive: true });
    writeFileSync(join(t.cwd, "p62/runs/clips/L/s01-seed7.mp4"), "paid");
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("already exists");
    expect(t.rw.creates).toHaveLength(0);
    expect(readFileSync(join(t.cwd, "p62/runs/clips/L/s01-seed7.mp4"), "utf8")).toBe("paid");
  });

  it("refuses when P62's log already has a call for that clip, naming the call and how to fetch it (exit 3), no call", async () => {
    const t = renderSetup();
    const log = join(t.cwd, "p62/runs/runway-calls.jsonl");
    mkdirSync(join(log, ".."), { recursive: true });
    const rows = [
      { event: "pre", call_id: "c1", our_estimate: 36, out: "p62/runs/clips/L/s01-seed7.mp4", label: "swap:L:s01:7" },
      { event: "created", call_id: "c1", task_id: "task-9", estimated_cost_credits: 36 },
      { event: "timeout", call_id: "c1", task_id: "task-9", waited_seconds: 1800 },
    ];
    writeFileSync(log, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("c1");
    expect(t.err.join("\n")).toContain("fetch --task task-9");
    expect(t.rw.creates).toHaveLength(0);
  });

  describe("a retry after a call that plainly failed", () => {
    const OUT = "p62/runs/clips/L/s01-seed7.mp4";
    const LOG = "p62/runs/runway-calls.jsonl";
    const failedCall = (id: string, code = "INTERNAL.BAD_OUTPUT.CODE01") => [
      { event: "pre", call_id: id, our_estimate: 36, out: OUT, seed: 7, label: "swap:L:s01:7" },
      { event: "created", call_id: id, task_id: `task-${id}`, estimated_cost_credits: 36 },
      { event: "final", call_id: id, task_id: `task-${id}`, status: "FAILED", cost_credits: 0, failure: "bad", failure_code: code, output_path: null, output_paths: [] },
    ];
    const refusedCall = (id: string, status = 429) => [
      { event: "pre", call_id: id, our_estimate: 36, out: OUT, seed: 7, label: "swap:L:s01:7" },
      { event: "submit_error", call_id: id, status, error: "rate limited" },
    ];
    const seedLog = (cwd: string, rows: Record<string, unknown>[]) => {
      mkdirSync(join(cwd, "p62/runs"), { recursive: true });
      writeFileSync(join(cwd, LOG), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
    };

    it("runs after one FAILED call: one more call, same clip and seed, the retry line printed", async () => {
      const t = renderSetup();
      seedLog(t.cwd, failedCall("c1"));
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
      expect(t.rw.creates).toHaveLength(1);
      const pres = t.log().filter((r) => r.event === "pre");
      expect(pres).toHaveLength(2);
      expect(pres[1]).toMatchObject({ out: OUT, seed: 7 });
      const line = t.err.find((l) => l.includes("retry 1 of 2"));
      expect(line).toBeDefined();
      expect(line).toContain("FAILED");
      expect(line).toContain("INTERNAL.BAD_OUTPUT.CODE01");
      expect(existsSync(join(t.cwd, OUT))).toBe(true);
    });

    it("runs after one refused submit (429)", async () => {
      const t = renderSetup();
      seedLog(t.cwd, refusedCall("c1", 429));
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
      expect(t.rw.creates).toHaveLength(1);
      expect(t.err.find((l) => l.includes("retry 1 of 2"))).toContain("HTTP 429");
    });

    it("runs a second retry after two plainly failed calls, and says retry 2 of 2", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...failedCall("c1"), ...refusedCall("c2", 422)]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
      expect(t.rw.creates).toHaveLength(1);
      expect(t.err.some((l) => l.includes("retry 2 of 2"))).toBe(true);
      expect(t.err.some((l) => l.includes("retry 1 of 2"))).toBe(false);
    });

    it("refuses a fourth call after three plainly failed calls (exit 3), no call, and says so", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...failedCall("c1"), ...refusedCall("c2"), ...failedCall("c3")]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("tried three times");
      expect(t.err.join("\n")).toContain("not called again");
      expect(t.rw.creates).toHaveLength(0);
    });

    const balanceCall = (id: string) => [
      { event: "pre", call_id: id, our_estimate: 36, out: OUT, seed: 7, label: "swap:L:s01:7" },
      { event: "submit_error", call_id: id, status: 400, error: '400 {"error":"You do not have enough credits to run this task."}' },
    ];

    it("does not count balance refusals as retries: three of them, then a call, retry 0 of 2", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...balanceCall("b1"), ...balanceCall("b2"), ...balanceCall("b3")]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
      expect(t.rw.creates).toHaveLength(1);
      expect(t.err.join("\n")).toContain("3 balance refusals not counted");
      expect(t.err.join("\n")).toContain("retry 0 of 2");
    });

    it("still refuses after three counted failures, whatever balance refusals sit between them (exit 3)", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...failedCall("c1"), ...balanceCall("b1"), ...refusedCall("c2"), ...failedCall("c3")]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("tried three times");
      expect(t.rw.creates).toHaveLength(0);
    });

    it("counts two other failures beside balance refusals: retry 2 of 2", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...balanceCall("b1"), ...failedCall("c1"), ...balanceCall("b2"), ...refusedCall("c2", 422)]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
      expect(t.err.some((l) => l.includes("retry 2 of 2"))).toBe(true);
    });

    it("refuses as before when one earlier call is only a pre row, with its fetch hint list (exit 3), no call", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...failedCall("c1"), { event: "pre", call_id: "c2", our_estimate: 36, out: OUT }]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("may be running or already billed");
      expect(t.err.join("\n")).toContain("call c2");
      expect(t.rw.creates).toHaveLength(0);
    });

    it("refuses as before after a timeout, with the fetch hint (exit 3), no call", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [
        { event: "pre", call_id: "c1", our_estimate: 36, out: OUT },
        { event: "created", call_id: "c1", task_id: "task-9", estimated_cost_credits: 36 },
        { event: "timeout", call_id: "c1", task_id: "task-9", waited_seconds: 1800 },
      ]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("fetch --task task-9");
      expect(t.rw.creates).toHaveLength(0);
    });

    it("refuses as before when an engine fetch row wrote the clip path but has no pre row, even beside a failed call", async () => {
      const t = renderSetup();
      seedLog(t.cwd, [...failedCall("c1"), { event: "fetch", task_id: "task-7", output_path: OUT }]);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("may be running or already billed");
      expect(t.rw.creates).toHaveLength(0);
    });

    it("is still subject to the hard stop, counting the failed calls' credits as spentCredits does", async () => {
      const t = renderSetup();
      // A failed final that was billed (a moderation failure) counts its cost: 4,280 + 36 is past 4,300.
      const billed = failedCall("c1");
      (billed[2] as { cost_credits: number }).cost_credits = 4280;
      seedLog(t.cwd, billed);
      expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("past the hard stop of 4300");
      expect(t.rw.creates).toHaveLength(0);
    });

    it("still needs --yes", async () => {
      const t = renderSetup();
      seedLog(t.cwd, failedCall("c1"));
      expect(await main(t.args(), t.deps)).toBe(3);
      expect(t.rw.creates).toHaveLength(0);
    });
  });

  it("stops at P62's 4,300 credits, whatever P02's log holds", async () => {
    const t = renderSetup();
    spendLog(t.cwd, "p62/runs/runway-calls.jsonl", 4290);
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err).toContain(
      "Refusing: 4290 credits are already logged in p62/runs/runway-calls.jsonl; this estimate would take the total to 4326, past the hard stop of 4300.",
    );
    expect(t.err.join("\n")).not.toContain(" runs/runway-calls.jsonl");
    expect(t.rw.creates).toHaveLength(0);
    // Just inside the stop it runs: 4,264 + 36 = 4,300.
    const u = renderSetup();
    spendLog(u.cwd, "p62/runs/runway-calls.jsonl", 4264);
    expect(await main([...u.args(), "--yes"], u.deps)).toBe(0);
    expect(u.out.join("\n")).toContain("P62 spent 4300 of 4300");
  });

  it("names P62's log, not P02's, when its log cannot be read", async () => {
    const t = renderSetup();
    mkdirSync(join(t.cwd, "p62/runs"), { recursive: true });
    writeFileSync(join(t.cwd, "p62/runs/runway-calls.jsonl"), "not json\n");
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("p62/runs/runway-calls.jsonl line 1 is not valid JSON");
    expect(t.rw.creates).toHaveLength(0);
  });

  it("a bare pre row blocks a render of the same clip (exit 3), no call", async () => {
    const t = renderSetup();
    mkdirSync(join(t.cwd, "p62/runs"), { recursive: true });
    const pre = { event: "pre", call_id: "c1", our_estimate: 36, out: "p62/runs/clips/L/s01-seed7.mp4" };
    writeFileSync(join(t.cwd, "p62/runs/runway-calls.jsonl"), `${JSON.stringify(pre)}\n`);
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("c1");
    expect(t.rw.creates).toHaveLength(0);
  });

  it("an arm id that differs only in case is the same clip on a case-insensitive disk (exit 3), no call", async () => {
    const t = renderSetup();
    mkdirSync(join(t.cwd, "p62/runs"), { recursive: true });
    const pre = { event: "pre", call_id: "c1", our_estimate: 36, out: "p62/runs/clips/L/s01-seed7.mp4" };
    writeFileSync(join(t.cwd, "p62/runs/runway-calls.jsonl"), `${JSON.stringify(pre)}\n`);
    copyFileSync(GENESIS, join(t.cwd, "frames/l.png"));
    expect(await main([...t.args("l", "s01", 7, "frames/l.png"), "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("c1");
    expect(t.rw.creates).toHaveLength(0);
  });

  it("P02's log at 6,990 does not stop a P62 render, and is left as it was", async () => {
    const t = renderSetup();
    spendLog(t.cwd, "runs/runway-calls.jsonl", 6990);
    const before = readFileSync(join(t.cwd, "runs/runway-calls.jsonl"), "utf8");
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(0);
    expect(readFileSync(join(t.cwd, "runs/runway-calls.jsonl"), "utf8")).toBe(before);
  });

  it("refuses without --yes and past --max-credits (exit 3), no call", async () => {
    const t = renderSetup();
    expect(await main(t.args(), t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("estimate ~36 credits");
    expect(await main([...t.args(), "--yes", "--max-credits", "30"], t.deps)).toBe(3);
    expect(t.rw.creates).toHaveLength(0);
    expect(t.log()).toEqual([]);
  });

  it("is a usage error (exit 2) without a flag, with a bad seed or max-credits, an unknown wish, or an id with a slash", async () => {
    const t = renderSetup();
    const a = t.args();
    expect(await main(a.slice(0, -2), t.deps)).toBe(2); // no --seed
    expect(await main([...t.args(), "--max-credits", "zero", "--yes"], t.deps)).toBe(2);
    for (const bad of ["1.5", "-1", "x", "4294967296"]) expect(await main([...a.slice(0, -1), bad, "--yes"], t.deps)).toBe(2);
    expect(await main([...t.args("L", "s99"), "--yes"], t.deps)).toBe(2);
    expect(await main([...t.args("../x"), "--yes"], t.deps)).toBe(2);
    expect(await main([...t.args("L", "a/b"), "--yes"], t.deps)).toBe(2);
    expect(t.rw.creates).toHaveLength(0);
  });

  it("a failed task logs its row and exits 1, naming nothing as saved", async () => {
    const t = renderSetup([{ kind: "failed", failure: "moderation", failureCode: "SAFETY.INPUT.TEXT", cost: 36 }]);
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(1);
    expect(t.log().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(existsSync(join(t.cwd, "p62/runs/clips/L/s01-seed7.mp4"))).toBe(false);
    expect(existsSync(join(t.cwd, "runs/runway-calls.jsonl"))).toBe(false);
  });

  it("a task still running exits 4 and prints the fetch command for P62's log", async () => {
    const t = renderSetup([{ kind: "timeout" }]);
    expect(await main([...t.args(), "--yes"], t.deps)).toBe(4);
    expect(t.err.join("\n")).toContain("p62/runs/runway-calls.jsonl");
  });
});

describe("swap, end to end on fakes", () => {
  // The echo client's price prompts say "lines", a register word, so the render would refuse them: this
  // client answers like echo with a clean price prompt that differs per wish.
  function cleanClient(): FakeClient {
    const echo = echoClient();
    let n = 0;
    return {
      calls: echo.calls,
      create: async (p) => {
        const res = await echo.create(p);
        n += 1;
        const body = JSON.parse(res.content.find((b) => b.type === "text")!.text!);
        body.price.prompt = `The sky loosens and runs down the yard, and the camera holds still, change number ${n}. No text on screen.`;
        return { ...res, content: [{ type: "text", text: JSON.stringify(body) }] };
      },
    };
  }

  it("asks ten wishes, then renders two wishes from two arms at one seed", async () => {
    const t = setup(cleanClient(), [OK(), OK(), OK(), OK()]);
    mkdirSync(join(t.cwd, "frames"));
    copyFileSync(GENESIS, join(t.cwd, "frames/L.png"));
    otherFrame(join(t.cwd, "frames/Hd.png"));
    expect(await main([...ASK, "--yes"], t.deps)).toBe(0);
    const answersPath = "p62/runs/swap/swap-answers.json";
    const file = t.answers();
    const priceOf = (id: string) => file.answers.find((a) => a.seed === id)!.price_prompt;
    const wishes = ["s01", "s06"];
    for (const wish of wishes) {
      for (const arm of ["L", "Hd"]) {
        const code = await main(["swap", "render", "--answers", answersPath, "--wish", wish, "--arm", arm, "--frame", `frames/${arm}.png`, "--seed", "7", "--yes"], t.deps);
        expect(code).toBe(0);
      }
    }
    for (const wish of wishes) {
      for (const arm of ["L", "Hd"]) {
        expect(existsSync(join(t.cwd, `p62/runs/clips/${arm}/${wish}-seed7.mp4`))).toBe(true);
        expect(existsSync(join(t.cwd, `p62/runs/clips/${arm}/${wish}-seed7-last.png`))).toBe(true);
      }
    }
    const log = readFileSync(join(t.cwd, "p62/runs/runway-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { event: string });
    expect(log.filter((r) => r.event === "final")).toHaveLength(4);
    const creates = t.rw.creates.map((c) => c.body);
    expect(creates).toHaveLength(4);
    expect(creates.map((b) => b.promptText)).toEqual([priceOf("s01"), priceOf("s01"), priceOf("s06"), priceOf("s06")]);
    for (const [a, b] of [[creates[0]!, creates[1]!], [creates[2]!, creates[3]!]] as const) {
      expect({ ...a, promptImage: "" }).toEqual({ ...b, promptImage: "" });
      expect(a.promptImage).not.toBe(b.promptImage);
    }
    expect(priceOf("s01")).not.toBe(priceOf("s06"));
    // P02's own files are untouched: nothing was written to runs/ or world/.
    expect(existsSync(join(t.cwd, "runs"))).toBe(false);
    expect(existsSync(join(t.cwd, "world"))).toBe(false);
  });
});
