import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArbiterClient, ArbiterResponse } from "../src/arbiter.ts";
import { resetBannedForTests } from "../src/banned.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { parseWorld } from "../src/world.ts";
import type { Decision } from "../src/witness.ts";
import { echoClient, fakeClient, userText } from "./fake-client.ts";
import { BANNED_FIXTURE, clock, rawFixture } from "./fixtures.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));

function setup(client: ArbiterClient, confirm: () => Promise<Decision> = async () => "take") {
  const cwd = mkdtempSync(join(tmpdir(), "owd-cli-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm,
  };
  return { cwd, out, err, deps };
}

beforeEach(() => {
  vi.stubEnv("OWD_BANNED_FILE", BANNED_FIXTURE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetBannedForTests();
});

describe("engine seeds run --dry", () => {
  it("prints the call count and refuses without --yes (exit 3)", async () => {
    const client = echoClient();
    const { deps, out, err } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry"], deps)).toBe(3);
    expect(out.join("\n")).toContain("20 arbiter calls");
    expect(err.join("\n")).toContain("Refusing without --yes.");
    expect(client.calls).toHaveLength(0);
  });

  it("refuses a non-dry run in this sub-plan (exit 2)", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--yes"], deps)).toBe(2);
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
    const refusal = rawFixture("response-refusal") as ArbiterResponse;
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

  it("silent: witnesses, applies and saves world.json; ledger reads it back", async () => {
    const { deps, cwd, out } = setup(echoClient());
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(0);
    const world = parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
    expect(world.genesis.mode).toBe("silent");
    expect(world.nodes.map((n) => [n.id, n.branch, n.wish.text])).toEqual([["n001", "trunk", "Let it rain."]]);
    expect(out.join("\n")).toContain("Verdict: accrete -> node n001 on trunk");
    out.length = 0;
    expect(await main(["ledger"], deps)).toBe(0);
    expect(out).toEqual(["trunk: wishes 1 · standing 1 · charge-wishes 0 · credits 0"]);
  });

  it("readback: reword re-calls, take stamps", async () => {
    const client = echoClient();
    const confirm = vi.fn<() => Promise<Decision>>().mockResolvedValueOnce("reword").mockResolvedValueOnce("take");
    const { deps } = setup(client, confirm);
    expect(await main(["wish", "Let it rain.", "--witness", "readback", "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(2);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("exits 1 on a refusal and writes nothing", async () => {
    const { deps, cwd, err } = setup(fakeClient([rawFixture("response-refusal") as ArbiterResponse]));
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(1);
    expect(err.join("\n")).toContain("arbiter declined");
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);
  });
});

describe("engine ledger", () => {
  it("exits 1 when there is no world", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["ledger"], deps)).toBe(1);
  });
});
