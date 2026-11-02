/** Sub-plan B3, task 1: wish and rewish show the arbiter the frame the wish starts from. */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ArbiterParams } from "../src/arbiter.ts";
import { planRender, recordRender } from "../src/chain.ts";
import type { Kind, LaneName } from "../src/chain.ts";
import { main } from "../src/cli.ts";
import { GENESIS_FRAME_LINE } from "../src/laws.ts";
import type { CliDeps } from "../src/cli.ts";
import type { World } from "../src/schema.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { echoClient, fakeClient, textResponse, userImage, userText } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { BANNED, clock, fakePng, fixture, framePathOf, writeFakeFrames } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

function render(w: World, node: string, lane: LaneName, kind: Kind): World {
  const plan = planRender(w, node, lane, kind, false);
  return recordRender(w, plan, { task_id: `t-${node}-${lane}`, credits: plan.seconds * 12 });
}

/** Both probes on each node given, in order. */
function probed(w: World, ids: string[]): World {
  for (const n of ids) for (const l of ["wished", "billed"] as const) w = render(w, n, l, "probe");
  return w;
}

async function setup(client: FakeClient, world: World | null) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-frame-"));
  mkdirSync(join(cwd, "world"));
  const worldPath = join(cwd, "world/world.json");
  writeFakeFrames(cwd, world ?? newWorld(DEFAULT_GENESIS));
  if (world) await saveWorld(worldPath, world);
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {},
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      throw new Error("no Runway call");
    },
    download: async () => {
      throw new Error("no download");
    },
  };
  const rows = (file: string) =>
    readFileSync(join(cwd, "runs", file), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
  return { cwd, out, err, deps, client, rows, worldPath };
}

/** Which frame a call sent (a stand-in PNG names its own path). */
function sent(p: ArbiterParams | undefined): string | undefined {
  const img = p === undefined ? undefined : userImage(p);
  return img === undefined ? undefined : framePathOf(img.data);
}

const sha = (cwd: string, p: string) => createHash("sha256").update(readFileSync(join(cwd, p))).digest("hex");

describe("engine wish shows the arbiter its start frame", () => {
  it("the first wish: the genesis frame, as a PNG image block before the text", async () => {
    const t = await setup(echoClient(), null);
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(1);
    expect(userImage(t.client.calls[0]!)?.media_type).toBe("image/png");
    expect(sent(t.client.calls[0])).toBe("world/frames/genesis.png");
    const content = t.client.calls[0]?.messages[0]?.content;
    expect(Array.isArray(content) && content.map((b) => b.type)).toEqual(["image", "text"]);
  });

  it("a trunk wish: the head's billed last frame", async () => {
    const t = await setup(echoClient(), probed(threeWishes(), ["n001", "n002"]));
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(0);
    expect(sent(t.client.calls[0])).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("a wish on a fork branch: its head's billed last frame", async () => {
    const t = await setup(echoClient(), probed(threeWishes(), ["n001", "n002", "n003"]));
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--branch", "b1", "--yes"], t.deps)).toBe(0);
    expect(sent(t.client.calls[0])).toBe("world/frames/n003-billed-probe-0-last.png");
  });

  it("the Frame line names the frame the image is, not the head's grant and price text", async () => {
    const root = await setup(echoClient(), null);
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], root.deps)).toBe(0);
    expect(userText(root.client.calls[0]!)).toContain(`\nFrame: ${GENESIS_FRAME_LINE} The image is this frame.\n`);
    const w = probed(threeWishes(), ["n001", "n002"]);
    const t = await setup(echoClient(), w);
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(0);
    const text = userText(t.client.calls[0]!);
    expect(text).toContain(
      "\nFrame: The image is the frame this wish starts from: the last frame of n002's billed clip. Draw from the image, not from any text here.\n",
    );
    expect(text).not.toContain(GENESIS_FRAME_LINE); // the genesis words describe the untouched yard, not this frame
    expect(text).not.toContain("Light the trains' lamps"); // nor the head's wish
    const n2 = w.nodes[1]!;
    expect(text).not.toContain(n2.arbiter.grant.text);
    expect(text).not.toContain(n2.arbiter.price.text);
  });

  it("refuses (exit 2, no call, nothing written) while the head's billed clip predates its answer, or is missing", async () => {
    const stale = probed(threeWishes(), ["n001", "n002"]);
    stale.nodes[1] = { ...stale.nodes[1]!, witnessed_at: "2026-11-02T11:00:00.000Z" };
    for (const w of [stale, probed(threeWishes(), ["n001"])]) {
      const t = await setup(echoClient(), w);
      const before = readFileSync(t.worldPath, "utf8");
      expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(2);
      expect(t.err.at(-1)).toBe("probe n002 first: the arbiter looks at its billed last frame");
      expect(t.client.calls).toHaveLength(0);
      expect(readFileSync(t.worldPath, "utf8")).toBe(before);
    }
  });

  it("refuses (exit 2, no call) when the start frame is not on disk", async () => {
    const t = await setup(echoClient(), probed(threeWishes(), ["n001", "n002"]));
    rmSync(join(t.cwd, "world/frames/n002-billed-probe-0-last.png"));
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("world/frames/n002-billed-probe-0-last.png is not on disk");
    expect(t.client.calls).toHaveLength(0);
  });

  it("exits 1 (no call, nothing written) when the start frame is not a PNG", async () => {
    const t = await setup(echoClient(), probed(threeWishes(), ["n001", "n002"]));
    writeFileSync(join(t.cwd, "world/frames/n002-billed-probe-0-last.png"), "not a png");
    const before = readFileSync(t.worldPath, "utf8");
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(1);
    expect(t.err.at(-1)).toBe("world/frames/n002-billed-probe-0-last.png is not a PNG");
    expect(t.client.calls).toHaveLength(0);
    expect(readFileSync(t.worldPath, "utf8")).toBe(before);
  });

  it("the call log records the frame's path and sha256, never its data", async () => {
    const t = await setup(echoClient(), probed(threeWishes(), ["n001", "n002"]));
    expect(await main(["wish", "Ring the bell.", "--witness", "silent", "--yes"], t.deps)).toBe(0);
    const p = "world/frames/n002-billed-probe-0-last.png";
    const [row] = t.rows("arbiter-calls.jsonl");
    expect(row?.frame).toEqual({ path: p, sha256: sha(t.cwd, p) });
    const data = fakePng(p).toString("base64");
    expect(readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8")).not.toContain(data);
  });
});

describe("engine rewish shows the arbiter each node's start frame", () => {
  it("the root node: the genesis frame; the answers and call logs record path and sha256, never the data", async () => {
    const w = probed(threeWishes(), ["n001", "n002"]);
    const t = await setup(fakeClient([textResponse({ ...fixture("accrete-rain"), reasoning: "rewished" })]), w);
    await main(["rewish", "--from", "n001", "--witness", "readback", "--yes"], t.deps);
    expect(sent(t.client.calls[0])).toBe("world/frames/genesis.png");
    const frame = { path: "world/frames/genesis.png", sha256: sha(t.cwd, "world/frames/genesis.png") };
    expect(t.rows("rewish-answers.jsonl")[0]?.frame).toEqual(frame);
    expect(t.rows("arbiter-calls.jsonl")[0]?.frame).toEqual(frame);
    const data = fakePng("world/frames/genesis.png").toString("base64");
    for (const f of ["rewish-answers.jsonl", "arbiter-calls.jsonl"]) expect(readFileSync(join(t.cwd, "runs", f), "utf8")).not.toContain(data);
  });

  it("a trunk node: its parent's billed last frame", async () => {
    const w = probed(threeWishes(), ["n001", "n002"]);
    const t = await setup(fakeClient([textResponse({ ...fixture("accrete-lamps"), reasoning: "rewished" })]), w);
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(sent(t.client.calls[0])).toBe("world/frames/n001-billed-probe-0-last.png");
  });

  it("a fork's first wish: its from_node's billed last frame", async () => {
    const w = probed(threeWishes(), ["n001", "n002", "n003"]);
    const t = await setup(fakeClient([textResponse({ ...fixture("fork-rain-stops"), reasoning: "rewished" })]), w);
    expect(await main(["rewish", "--from", "n003", "--witness", "readback", "--yes"], t.deps)).toBe(0);
    expect(sent(t.client.calls[0])).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("refuses (exit 2) before the cost line and any call when the first node's parent frame is stale", async () => {
    const w = probed(threeWishes(), ["n001", "n002"]);
    w.nodes[0] = { ...w.nodes[0]!, witnessed_at: "2026-11-02T11:00:00.000Z" };
    const t = await setup(fakeClient([]), w);
    expect(await main(["rewish", "--from", "n002", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("probe n001 first");
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
  });

  it("stops (exit 2) at the next node, whose parent's clip now predates its new answer", async () => {
    const w = probed(threeWishes(), ["n001", "n002"]);
    const t = await setup(fakeClient([textResponse({ ...fixture("accrete-rain"), reasoning: "rewished" })]), w);
    expect(await main(["rewish", "--from", "n001", "--witness", "readback", "--yes"], t.deps)).toBe(2);
    expect(t.client.calls).toHaveLength(1);
    expect(t.err.join("\n")).toContain("rewish stopped at n002: probe n001 first");
  });
});
