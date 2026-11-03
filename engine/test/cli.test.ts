import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { PassThrough } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import type { ArbiterClient } from "../src/arbiter.ts";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { WitnessClosed, askTake, main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { DEFAULT_GENESIS, newWorld, parseWorld } from "../src/world-core.ts";
import { echoClient, fakeClient, responseFixture, textResponse, userText } from "./fake-client.ts";
import { BANNED, clock, fixture, wish, writeFakeFrames } from "./fixtures.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));

function setup(client: ArbiterClient, confirm: () => Promise<void> = async () => {}, over: Partial<CliDeps> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-cli-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  writeFakeFrames(cwd, newWorld(DEFAULT_GENESIS)); // the genesis frame a first wish shows the arbiter (sub-plan B3)
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm,
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      throw new Error("no Runway call in these tests");
    },
    download: async () => {
      throw new Error("no download in these tests");
    },
    ...over,
  };
  return { cwd, out, err, deps };
}

const NO_LIST = { loadBanned: () => loadBannedFromEnv({}) };

describe("the banned list is required for paid commands", () => {
  it("exits 3 before the --yes check when OWD_BANNED_FILE is unset", async () => {
    for (const argv of [
      ["wish", "Let it rain."],
      ["wish", "Let it rain.", "--yes"],
      ["seeds", "run", "seeds.yaml", "--dry"],
      ["seeds", "run", "seeds.yaml", "--dry", "--yes"],
    ]) {
      const client = echoClient();
      const { deps, err } = setup(client, undefined, NO_LIST);
      expect(await main(argv, deps)).toBe(3);
      expect(err.join("\n")).toContain("OWD_BANNED_FILE is not set");
      expect(err.join("\n")).not.toContain("Refusing without --yes.");
      expect(client.calls).toHaveLength(0);
    }
  });

  it("does not need the list to read the ledger", async () => {
    const { deps } = setup(echoClient(), undefined, NO_LIST);
    expect(await main(["ledger"], deps)).toBe(1); // no world, but no list error either
  });
});

describe("engine seeds run --dry", () => {
  it("prints the call count and refuses without --yes (exit 3)", async () => {
    const client = echoClient();
    const { deps, out, err } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry"], deps)).toBe(3);
    expect(out.join("\n")).toContain("20 arbiter calls");
    expect(out.join("\n")).toContain("about $1.00; worst case 40 calls (one re-call each), about $2.00");
    expect(out.join("\n")).toContain("no Runway call, but it makes paid Claude calls");
    expect(err.join("\n")).toContain("Refusing without --yes.");
    expect(client.calls).toHaveLength(0);
  });

  it("a run without --dry takes one mode: --witness both (or none) exits 2", async () => {
    const { deps, err } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--yes"], deps)).toBe(2);
    expect(await main(["seeds", "run", "seeds.yaml", "--yes"], deps)).toBe(2);
    expect(err.at(-1)).toBe("a real seeds run writes one world in one mode: --witness readback (or silent)");
  });

  it("writes both transcripts, logs 20 calls, and leaves world.json alone", async () => {
    const client = echoClient();
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry", "--yes"], deps)).toBe(0);

    const readback = readFileSync(join(cwd, "runs/round0-readback.md"), "utf8");
    const silent = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    for (const t of [readback, silent]) {
      expect(t.match(/^## s\d\d · /gm)).toHaveLength(10);
      expect(t).toContain("| trunk | - | 10 | 10 | 45 | 0 |");
    }
    expect(readback).toContain("Shown before the stamp:");
    expect(readback).toContain("Taken automatically (no one at the terminal)");
    expect(readback.indexOf("> Reading:")).toBeLessThan(readback.indexOf("- Verdict:"));
    expect(silent).toContain("- Log, reading:");
    expect(silent).not.toContain("Shown before the stamp:");

    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);

    const rows = readFileSync(join(cwd, "runs/arbiter-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(rows).toHaveLength(20);
    expect(Object.keys(rows[0])).toEqual([
      "time", "label", "model", "requested_model", "stop_reason", "attempt",
      "input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens",
    ]);
    expect(rows[0].label).toBe("round0:readback:s01");
    expect(rows[0].time).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  });

  it("appends every parsed answer to runs/round0-answers.jsonl", async () => {
    const { deps, cwd } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry", "--yes"], deps)).toBe(0);
    const rows = readFileSync(join(cwd, "runs/round0-answers.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(rows).toHaveLength(20);
    expect(Object.keys(rows[0])).toEqual(["time", "seed", "mode", "attempt", "violations", "answer"]);
    expect(rows[0]).toMatchObject({ seed: "s01", mode: "readback", attempt: 1, violations: [] });
    expect(rows[19]).toMatchObject({ seed: "s10", mode: "silent" });
    expect(rows[0].answer.price.taken_from).toBe("Let it rain.");
  });

  it("puts the calls log and the answers file under --out", async () => {
    const { deps, cwd } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--out", "round0", "--yes"], deps)).toBe(0);
    for (const f of ["arbiter-calls.jsonl", "round0-answers.jsonl", "round0-silent.md"]) {
      expect(existsSync(join(cwd, "round0", f))).toBe(true);
      expect(existsSync(join(cwd, "runs", f))).toBe(false);
    }
  });

  it("records a connection error as that seed's entry, carries on, and still writes the transcript", async () => {
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient = {
      create: async (p) => {
        n += 1;
        if (n === 2) throw new Anthropic.APIConnectionError({ message: "Connection error." });
        return echo.create(p);
      },
    };
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
    const t = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    expect(t).toMatch(/## s02[^\n]*\n\nRole: [^\n]*\n\n\*\*No grant\.\*\* Claude API error: Connection error\./);
    expect(t).toContain("| trunk | - | 9 |");
  });

  it("never stores a banned word in the answers file, the transcript or the calls log", async () => {
    const echo = echoClient();
    let n = 0;
    const bad = textResponse({ ...fixture("accrete-rain"), reasoning: "A Zebrafoo pays, and a quuxbar too." });
    const client: ArbiterClient = { create: async (p) => (++n <= 2 ? bad : echo.create(p)) };
    const { deps, cwd } = setup(client);
    writeFileSync(
      join(cwd, "few.yaml"),
      [
        "version: 1",
        "seeds:",
        '  - { id: s01, text: "Let it rain.", paid_by: null, term: null, role: "rejected twice", expect: accrete }',
        '  - { id: s02, text: "Bring a zebrafoo.", paid_by: null, term: null, role: "banned wish", expect: accrete }',
        '  - { id: s03, text: "Bring the birds back.", paid_by: null, term: null, role: plain, expect: accrete }',
      ].join("\n"),
    );
    expect(await main(["seeds", "run", "few.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
    const answers = readFileSync(join(cwd, "runs/round0-answers.jsonl"), "utf8");
    expect(answers.split("\n").filter(Boolean)).toHaveLength(3);
    expect(answers).toContain('"reasoning":"A [withheld] pays, and a [withheld] too."');
    const transcript = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    expect(transcript).toContain('## s02 · "Bring a [withheld]."');
    for (const f of [answers, transcript, readFileSync(join(cwd, "runs/arbiter-calls.jsonl"), "utf8")]) {
      expect(f).not.toMatch(/zebrafoo|quux(bar|baz)/i);
    }
  });

  it("a 401 stops the round after one seed; the transcript is still written", async () => {
    let n = 0;
    const client: ArbiterClient = {
      create: async () => {
        n += 1;
        throw Anthropic.APIError.generate(401, { type: "error", error: { type: "authentication_error", message: "invalid key" } }, undefined, new Headers());
      },
    };
    const { deps, cwd, err } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry", "--yes"], deps)).toBe(1);
    expect(n).toBe(1);
    expect(err.join("\n")).toContain("round stopped at s01 (readback): Claude API error: 401");
    const t = readFileSync(join(cwd, "runs/round0-readback.md"), "utf8");
    expect(t.match(/^## s\d\d · /gm)).toHaveLength(1);
    expect(t).toContain("**No grant.** Claude API error: 401");
    expect(existsSync(join(cwd, "runs/round0-silent.md"))).toBe(false); // the second mode never started
  });

  it("a 529 is recorded for that seed and the round carries on", async () => {
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient = {
      create: async (p) => {
        n += 1;
        if (n === 1) throw Anthropic.APIError.generate(529, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, undefined, new Headers());
        return echo.create(p);
      },
    };
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
    const t = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    expect(t.match(/^## s\d\d · /gm)).toHaveLength(10);
    expect(t).toContain("**No grant.** Claude API error: 529");
    expect(t).toContain("| trunk | - | 9 |");
  });

  it("any other error (a bug) stops the round at once", async () => {
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient = {
      create: async (p) => {
        n += 1;
        if (n === 3) throw new RangeError("a bug");
        return echo.create(p);
      },
    };
    const { deps, cwd, err } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(1);
    expect(n).toBe(3);
    expect(err.join("\n")).toContain("round stopped at s03 (silent): RangeError: a bug");
    expect(readFileSync(join(cwd, "runs/round0-silent.md"), "utf8").match(/^## s\d\d · /gm)).toHaveLength(3);
  });

  it("reports both errors when the transcript write fails after a stop", async () => {
    const client: ArbiterClient = {
      create: async () => {
        throw Anthropic.APIError.generate(403, { type: "error", error: { type: "permission_error", message: "no" } }, undefined, new Headers());
      },
    };
    const { deps, cwd, err } = setup(client);
    mkdirSync(join(cwd, "runs/round0-silent.md"), { recursive: true }); // a directory where the transcript goes
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(1);
    const e = err.join("\n");
    expect(e).toContain("round stopped at s01 (silent): Claude API error: 403");
    expect(e).toContain("transcript not written");
    expect(e).toContain("EISDIR");
  });

  it("fails before any client call when the out dir cannot be written", async () => {
    let made = 0;
    const echo = echoClient();
    const { deps, cwd, err } = setup(echo, undefined, {
      client: () => {
        made += 1;
        return echo;
      },
    });
    writeFileSync(join(cwd, "blocked"), "a file, not a directory");
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--out", "blocked", "--yes"], deps)).toBe(1);
    expect(made).toBe(0);
    expect(echo.calls).toHaveLength(0);
    expect(err.join("\n")).toMatch(/^cannot write the run logs in blocked \((EEXIST|ENOTDIR)\)$/m);
  });

  it("runs readback without a terminal (the take is automatic)", async () => {
    const { deps } = setup(echoClient(), undefined, { interactive: false });
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "readback", "--dry", "--yes"], deps)).toBe(0);
  });

  it("help says --dry still makes paid Claude calls, and an empty banned list is fine", async () => {
    const { deps, err } = setup(echoClient());
    expect(await main(["help"], deps)).toBe(2);
    expect(err.join("\n")).toContain("--dry  text only: no Runway call, but it makes paid Claude calls");
    expect(err.join("\n")).toContain("OWD_BANNED_FILE: a file of regexes to keep out of prompts and outputs; an empty file is fine");
  });

  it("runs with an empty banned list", async () => {
    const { deps } = setup(echoClient(), undefined, { loadBanned: () => [] });
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
  });

  it("never sends a seed's role or expect to the arbiter", async () => {
    const client = echoClient();
    const { deps } = setup(client);
    await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps);
    const allowed = /^(Wish: |Paid by: |Term: |Witness mode: |Frame: |Standing grants:$|Ledger: |- n\d{3} \| |\(none\)$)/;
    for (const call of client.calls) {
      for (const line of userText(call).split("\n")) expect(line).toMatch(allowed);
    }
  });

  it("records a declined seed in the transcript and carries on", async () => {
    const refusal = responseFixture("response-refusal");
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient = { create: async (p) => (n++ === 0 ? refusal : echo.create(p)) };
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
    const t = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    expect(t).toContain("**No grant.** arbiter declined (category: general_harms)");
    expect(t).toContain("| trunk | - | 9 |");
  });
});

describe("engine wish", () => {
  it("refuses without --yes (exit 3)", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["wish", "Let it rain."], deps)).toBe(3);
  });

  it("silent: witnesses, applies and saves world.json; prints grant, price and stamp only; ledger reads it back", async () => {
    const { deps, cwd, out } = setup(echoClient());
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(0);
    const world = parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
    expect(world.genesis.mode).toBe("silent");
    expect(world.nodes.map((n) => [n.id, n.branch, n.wish.text])).toEqual([["n001", "trunk", "Let it rain."]]);
    expect(world.nodes[0]?.arbiter.reading).toBe("The witness reads: Let it rain."); // the reading goes to the log
    expect(out.slice(1)).toEqual([
      "Witnessed at 2026-11-02T10:00:00.000Z",
      "Grant at 2026-11-02T10:00:00.000Z: Rain falls across the yard.",
      "Price at 2026-11-02T10:00:02.000Z: The rain washes the grey out of the sky, and the sky thins to bare paper.",
    ]);
    out.length = 0;
    expect(await main(["ledger"], deps)).toBe(0);
    expect(out).toEqual(["trunk: wishes 1 · standing 1 · charge-wishes 0 · credits 0"]);
  });

  it("readback: one arbiter call, one confirmation, then the stamp", async () => {
    const client = echoClient();
    const confirm = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const { deps, cwd } = setup(client, confirm);
    expect(await main(["wish", "Let it rain.", "--witness", "readback", "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(1);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8")).genesis.mode).toBe("readback");
  });

  it("readback is the default witness mode", async () => {
    const client = echoClient();
    const confirm = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const { deps } = setup(client, confirm);
    expect(await main(["wish", "Let it rain.", "--yes"], deps)).toBe(0);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("help says readback is the project's mode and there is no reword", async () => {
    const { deps, err } = setup(echoClient());
    expect(await main([], deps)).toBe(2);
    const u = err.join("\n");
    expect(u).toContain("readback is the project's mode");
    expect(u).not.toMatch(/reword/i);
  });

  it("prints the worst case before refusing", async () => {
    const { deps, out } = setup(echoClient());
    expect(await main(["wish", "Let it rain.", "--witness", "silent"], deps)).toBe(3);
    expect(out.join("\n")).toContain("worst case 2 calls, about $0.10");
    out.length = 0;
    expect(await main(["wish", "Let it rain.", "--witness", "readback"], deps)).toBe(3);
    expect(out.join("\n")).toContain("worst case 2 calls, about $0.10");
    expect(out.join("\n")).not.toMatch(/reword/i);
  });

  it("exits 2 when the wish uses a banned word, before any call and without echoing it", async () => {
    const client = echoClient();
    const { deps, err, out, cwd } = setup(client);
    expect(await main(["wish", "Bring a Zebrafoo to the yard.", "--witness", "silent", "--yes"], deps)).toBe(2);
    expect(err).toEqual(["this wish uses a word the project keeps out; reword it"]);
    expect([...err, ...out].join("\n").toLowerCase()).not.toContain("zebrafoo");
    expect(client.calls).toHaveLength(0);
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);
  });

  it("exits 2 when a word of the wish mixes Latin with Cyrillic or Greek, before any call and without echoing it", async () => {
    const client = echoClient();
    const { deps, err, out } = setup(client);
    expect(await main(["wish", "Bring a z\u0435brafoo to the yard.", "--witness", "silent", "--yes"], deps)).toBe(2);
    expect(err).toEqual(["a word in this wish mixes Latin letters with Cyrillic or Greek ones; write each word in one alphabet"]);
    expect([...err, ...out].join("\n")).not.toContain("z\u0435brafoo");
    expect(client.calls).toHaveLength(0);
  });

  it("exits 2 when a banned word is spelled past the patterns (a joiner, fullwidth letters)", async () => {
    for (const spelled of ["zebra\u2060foo", "\uFF5A\uFF45\uFF42\uFF52\uFF41\uFF46\uFF4F\uFF4F"]) {
      const client = echoClient();
      const { deps, err } = setup(client);
      expect(await main(["wish", `Bring a ${spelled} to the yard.`, "--witness", "silent", "--yes"], deps)).toBe(2);
      expect(err).toEqual(["this wish uses a word the project keeps out; reword it"]);
      expect(client.calls).toHaveLength(0);
    }
  });

  it("exits 2 for readback without a terminal, before any call", async () => {
    for (const argv of [["wish", "Let it rain.", "--witness", "readback", "--yes"], ["wish", "Let it rain.", "--yes"]]) {
      const client = echoClient();
      const { deps, err } = setup(client, undefined, { interactive: false });
      expect(await main(argv, deps)).toBe(2);
      expect(err).toContain("readback needs a terminal; use --witness silent");
      expect(client.calls).toHaveLength(0);
    }
  });

  it("exits 1 when the terminal closes before take, and stamps nothing", async () => {
    const { deps, err, cwd } = setup(echoClient(), async () => {
      throw new WitnessClosed();
    });
    expect(await main(["wish", "Let it rain.", "--witness", "readback", "--yes"], deps)).toBe(1);
    expect(err.join("\n")).toContain("input closed before take; nothing was stamped");
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);
  });

  it("strips control characters from the wish and exits 2 over 500 characters", async () => {
    const client = echoClient();
    const { deps, err, cwd } = setup(client);
    expect(await main(["wish", "a".repeat(501), "--witness", "silent", "--yes"], deps)).toBe(2);
    expect(err).toEqual(["the wish is 501 characters; the limit is 500"]);
    expect(client.calls).toHaveLength(0);
    expect(await main(["wish", "Let it\u0007 rain.\nTwice.", "--witness", "silent", "--yes"], deps)).toBe(0);
    expect(parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8")).nodes[0]?.wish.text).toBe("Let it rain. Twice.");
  });

  it("exits 2 with one line for an unknown --branch, before any call", async () => {
    const client = echoClient();
    const { deps, err } = setup(client);
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--branch", "b9", "--yes"], deps)).toBe(2);
    expect(err).toEqual(['no branch "b9"']);
    expect(client.calls).toHaveLength(0);
  });

  it("exits 2 with one line for a bad option", async () => {
    for (const argv of [["wish", "Let it rain.", "--bogus"], ["seeds", "run", "seeds.yaml", "--dyr"], ["ledger", "--branch"]]) {
      const { deps, err } = setup(echoClient());
      expect(await main(argv, deps)).toBe(2);
      expect(err).toHaveLength(1);
      expect(err[0]).not.toContain("\n");
      expect(err[0]).not.toMatch(/at .*\.ts:\d+/);
    }
  });

  it("exits 1 on a refusal and writes nothing", async () => {
    const { deps, cwd, err } = setup(fakeClient([responseFixture("response-refusal")]));
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(1);
    expect(err.join("\n")).toContain("arbiter declined");
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);
  });
});

describe("askTake", () => {
  function io() {
    const input = new PassThrough();
    const output = new PassThrough();
    output.resume();
    return { input, output };
  }

  it("resolves only on take", async () => {
    const s = io();
    const p = askTake(wish("Let it rain."), fixture("accrete-rain"), s);
    s.input.write("take\n");
    await expect(p).resolves.toBeUndefined();
  });

  it("any other text re-prompts, and shows the reading once", async () => {
    const s = io();
    const shown: string[] = [];
    s.output.on("data", (b: Buffer) => shown.push(b.toString()));
    const p = askTake(wish("Let it rain."), fixture("accrete-rain"), s);
    let done = false;
    void p.then(() => (done = true));
    for (const t of ["r", "reword", "t", "yes", ""]) {
      s.input.write(`${t}\n`);
      await new Promise((r) => setTimeout(r, 5));
      expect(done).toBe(false);
    }
    s.input.write("take\n");
    await p;
    const text = shown.join("");
    expect(text.match(/type take to stamp it \(one wish: it can't be reworded\)/g)?.length).toBe(5);
    expect(text.match(/Reading:/g)?.length).toBe(1);
  });

  it("rejects when the input closes before an answer", async () => {
    const s = io();
    const p = askTake(wish("Let it rain."), fixture("accrete-rain"), s);
    s.input.end();
    await expect(p).rejects.toBeInstanceOf(WitnessClosed);
  });
});

describe("engine ledger", () => {
  it("exits 1 when there is no world", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["ledger"], deps)).toBe(1);
  });

  it("exits 2 with one line for an unknown --branch", async () => {
    const { deps, err } = setup(echoClient());
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(0);
    err.length = 0;
    expect(await main(["ledger", "--branch", "b9"], deps)).toBe(2);
    expect(err).toEqual(['no branch "b9"']);
  });
});
