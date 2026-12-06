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
import { fakeRunway } from "./fake-runway.ts";
import type { FakeRunway, Outcome } from "./fake-runway.ts";
import { BANNED, clock } from "./fixtures.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));
const STRINGS = fileURLToPath(new URL("./fixtures/swap-strings.json", import.meta.url));
const ASK = ["swap", "ask", "seeds.yaml", "--strings", "strings.json"];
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
      expect(sys).not.toContain(GENESIS_FRAME_LINE);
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

  it("leaves a usage error for an unknown subcommand", async () => {
    const { deps } = setup();
    expect(await main(["swap", "nope"], deps)).toBe(2);
  });
});
