/** Sub-plan D4b: engine branch new and engine witness (a visitor's wish promoted into the canonical world). */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fakeCf } from "../../web/tools/fake-cf.ts";
import { apply } from "../src/apply.ts";
import { planRender } from "../src/chain.ts";
import { WitnessClosed, main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { head } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import { MARK_SQL } from "../src/promote.ts";
import { downloadTo } from "../src/runway-node.ts";
import type { Clip, Node, World } from "../src/schema.ts";
import { DEFAULT_GENESIS, newWorld, parseWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { echoClient, userImage } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { FakeRunway, Outcome } from "./fake-runway.ts";
import { BANNED, clock, fixture, framePathOf, wish, writeFakeFrames } from "./fixtures.ts";
import { stampsAt, threeWishes } from "./build.ts";

const CLIP = readFileSync(fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url)));
const OK = (): Outcome => ({ kind: "ok", output: [dataUrl(CLIP)], cost: 60, estimated: 60 });
const HASH = "ab".repeat(32);

/** A world whose trunk ends at n010 with both finals rendered, as the canonical world does. */
function canonical(): World {
  // Ten wishes on the trunk, as the real world has, so the next node is n011; only n010 is rendered.
  let world = newWorld(DEFAULT_GENESIS);
  let last: Node | undefined;
  for (let i = 0; i < 10; i += 1) {
    const r = apply(world, { branch: "trunk", wish: wish(`Wish ${i + 1}.`), arbiter: fixture("accrete-lamps"), stamps: stampsAt(i * 60), source: "seed" });
    world = r.world;
    last = r.node;
  }
  const n = last as Node;
  expect(n.id).toBe("n010");
  const lane = (l: "wished" | "billed") => {
    const final: Clip = { path: `world/clips/n010-${l}-final-0.mp4`, task_id: `t-${l}`, model: "gen4.5", seconds: 5, seed: 1, credits: 60, regen: 0, answer_at: n.witnessed_at };
    return { frame_in: DEFAULT_GENESIS.frame, final, frame_out: `world/frames/n010-${l}-final-0-last.png` };
  };
  const node = { ...n, lanes: { wished: lane("wished"), billed: lane("billed") }, status: "final" as const };
  return { ...world, nodes: world.nodes.map((x) => (x.id === "n010" ? node : x)) };
}

interface Opts {
  world?: World;
  outcomes?: Outcome[];
  confirm?: CliDeps["confirm"];
  over?: Partial<CliDeps>;
}

async function setup(o: Opts = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-witness-"));
  const world = o.world ?? canonical();
  mkdirSync(join(cwd, "world/clips"), { recursive: true });
  writeFakeFrames(cwd, world);
  for (const n of world.nodes) for (const l of ["wished", "billed"] as const) {
    const c = n.lanes[l].final;
    if (c) writeFileSync(join(cwd, c.path), CLIP);
  }
  await saveWorld(join(cwd, "world/world.json"), world);
  const f = fakeCf();
  const sql: string[] = [];
  const inner = f.cf.fetch as typeof fetch;
  f.cf.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (init?.body) sql.push(String((JSON.parse(String(init.body)) as { sql?: string }).sql ?? ""));
    return await inner(input, init);
  }) as typeof fetch;
  const out: string[] = [];
  const err: string[] = [];
  const clients: FakeClient[] = [];
  let rw: FakeRunway = fakeRunway(o.outcomes ?? [OK(), OK()]);
  let runways = 0;
  const deps: CliDeps = {
    cwd,
    client: () => {
      const c = echoClient();
      clients.push(c);
      return c;
    },
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: o.confirm ?? (async () => {}),
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      runways += 1;
      return rw;
    },
    download: (url, dest) => downloadTo(url, dest),
    cf: () => f.cf,
    ...o.over,
  };
  const worldFile = join(cwd, "world/world.json");
  const read = () => parseWorld(readFileSync(worldFile, "utf8"));
  return {
    cwd, f, sql, out, err, deps, clients, read, worldFile,
    runways: () => runways,
    rw: () => rw,
    setRunway: (outcomes: Outcome[]) => {
      rw = fakeRunway(outcomes);
    },
    calls: () => clients.reduce((s, c) => s + c.calls.length, 0),
    logLines: () => (existsSync(join(cwd, "runs/witness.jsonl")) ? readFileSync(join(cwd, "runs/witness.jsonl"), "utf8").split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as Record<string, unknown>) : []),
  };
}
type T = Awaited<ReturnType<typeof setup>>;

const STAGE = "onewishdubplate-room-staging";
/** A visitor row as D1 holds it once its drafts are in. */
function seedRow(t: T, seq: number, over: Record<string, string | number | null> = {}, text = "Let it snow.", stage = STAGE): string {
  const id = `v${String(seq).padStart(3, "0")}`;
  const row: Record<string, string | number | null> = {
    id, seq, email_hash: HASH, created_ms: 1, reading_day: "2026-11-03", status: "done", lane_head_seq: 0,
    wish_json: JSON.stringify({ text, paid_by: null, term: null }), arbiter_json: JSON.stringify(fixture("accrete-rain")),
    witnessed_at: "2026-11-03T10:00:00.000Z", branch: "trunk",
    wished_status: "succeeded", billed_status: "succeeded", wished_credits: 24, billed_credits: 36,
    ...over,
  };
  const cols = Object.keys(row);
  t.f.db[stage]!.prepare(`INSERT INTO visitor_nodes (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...(Object.values(row) as never[]));
  return id;
}
const rowOf = (t: T, id: string, stage = STAGE) =>
  t.f.db[stage]!.prepare("SELECT status, promoted_as FROM visitor_nodes WHERE id = ?").get(id) as { status: string; promoted_as: string | null };
const WITNESS = (id: string, ...more: string[]) => ["witness", id, "--stage", "staging", ...more];
const GO = ["--yes", "--max-credits", "120"];

function allFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? allFiles(p) : [p];
  });
}
function keys(v: unknown): string[] {
  if (Array.isArray(v)) return v.flatMap(keys);
  if (v !== null && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]);
  return [];
}

describe("engine branch new", () => {
  it("opens a named branch at a node: next b id, no nodes, owing what a fork there would", async () => {
    const t = await setup({ world: threeWishes() });
    expect(await main(["branch", "new", "--name", "Room", "--from", "n002"], t.deps)).toBe(0);
    const w = t.read();
    expect(w.branches.at(-1)).toEqual({ id: "b2", name: "Room", from_node: "n002", inherited: ledger(threeWishes(), "trunk") });
    expect(w.nodes).toEqual(threeWishes().nodes);
    expect(t.out.join("\n")).toContain('branch b2 "Room" opened at n002');
    // Like any branch: the ledger command lists it, and its head is the node it opened at.
    expect(head(w, "b2")?.id).toBe("n002");
    expect(await main(["ledger", "--branch", "b2"], t.deps)).toBe(0);
  });

  it("refuses a name that exists, an unknown node and missing arguments, and changes nothing", async () => {
    const t = await setup({ world: threeWishes() });
    const before = readFileSync(t.worldFile, "utf8");
    expect(await main(["branch", "new", "--name", "trunk", "--from", "n001"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe('a branch named "trunk" already exists');
    expect(await main(["branch", "new", "--name", "Room", "--from", "n999"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toBe('no node "n999"');
    expect(await main(["branch", "new", "--name", "Room"], t.deps)).toBe(2);
    expect(await main(["branch", "old", "--name", "Room", "--from", "n001"], t.deps)).toBe(2);
    expect(readFileSync(t.worldFile, "utf8")).toBe(before);
    expect(await main(["branch", "new", "--name", "Room", "--from", "n001"], t.deps)).toBe(0);
    expect(await main(["branch", "new", "--name", "Room", "--from", "n001"], t.deps)).toBe(2);
    expect(t.read().branches.filter((b) => b.name === "Room")).toHaveLength(1);
  });
});

describe("engine witness: the happy path", () => {
  it("promotes a done wish: Room from n010, a visitor node with no hash, finals on both lanes, the row marked, exported", async () => {
    const t = await setup();
    const asked: string[] = [];
    t.deps.confirm = async (w) => {
      asked.push(w.text);
    };
    const id = seedRow(t, 1, {}, "Let it snow.");
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(0);
    const w = t.read();
    expect(w.branches.map((b) => [b.id, b.name, b.from_node])).toEqual([["trunk", "trunk", null], ["b1", "Room", "n010"]]);
    const n = w.nodes.find((x) => x.id === "n011")!;
    expect(n).toMatchObject({ branch: "b1", parent: "n010", source: "visitor", status: "final" });
    expect(n).not.toHaveProperty("visitor");
    expect(n.wish).toEqual({ text: "Let it snow.", paid_by: null, term: null });
    // Finals on both lanes, 5 s Gen-4.5, 60 credits each, with no probe (the room's drafts were the preview).
    for (const l of ["wished", "billed"] as const) {
      expect(n.lanes[l].final).toMatchObject({ model: "gen4.5", seconds: 5, credits: 60, regen: 0, path: `world/clips/n011-${l}-final-0.mp4` });
      expect(n.lanes[l].probe).toBeUndefined();
      expect(n.lanes[l].frame_in).toBe("world/frames/n010-billed-final-0-last.png");
    }
    // Readback, take only: the visitor's words were shown; the arbiter was asked once, with n010's real billed last frame.
    expect(asked).toEqual(["Let it snow."]);
    expect(t.calls()).toBe(1);
    expect(framePathOf(userImage(t.clients[0]!.calls[0]!)!.data)).toBe("world/frames/n010-billed-final-0-last.png");
    expect(t.rw().creates.map((c) => [c.body.model, c.body.duration, c.body.promptText])).toEqual([
      ["gen4.5", 5, n.arbiter.grant.prompt],
      ["gen4.5", 5, n.arbiter.price.prompt],
    ]);
    // The row, through the API.
    expect(rowOf(t, id)).toEqual({ status: "promoted", promoted_as: "n011" });
    expect(t.logLines().map((l) => [l.event, l.node])).toEqual([["witnessed", "n011"], ["marked", "n011"]]);
    // Exported, with no email hash anywhere, and the next steps for Aaron.
    const exported = JSON.parse(readFileSync(join(t.cwd, "web/.world-export/world.json"), "utf8")) as unknown;
    expect(keys(exported)).not.toContain("email_hash");
    expect(keys(exported)).not.toContain("visitor");
    const said = t.out.join("\n");
    expect(said).toContain("Next, for Aaron");
    expect(said).toContain("tools/media.py");
    expect(said).toContain("npm run world -w web");
    expect(said).toContain("deploy-staging.sh");
  });

  it("never reads, logs or writes the visitor's email hash", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(0);
    expect(t.sql.length).toBeGreaterThan(0);
    for (const s of t.sql) expect(s).not.toContain("email_hash");
    const files = allFiles(t.cwd).filter((p) => !p.endsWith(".mp4") && !p.endsWith(".png"));
    for (const p of files) expect(readFileSync(p, "utf8"), p).not.toContain(HASH);
    expect(t.out.join("\n") + t.err.join("\n")).not.toContain(HASH);
  });

  it("finds Room by its name, creates it once, and reuses it for the second wish (at the new head's billed final)", async () => {
    const t = await setup();
    const a = seedRow(t, 1, {}, "Let it snow.");
    const b = seedRow(t, 2, {}, "Let the lamps hum.");
    expect(await main(WITNESS(a, ...GO), t.deps)).toBe(0);
    t.setRunway([OK(), OK()]);
    expect(await main(WITNESS(b, ...GO), t.deps)).toBe(0);
    const w = t.read();
    expect(w.branches.filter((x) => x.name === "Room")).toHaveLength(1);
    expect(w.branches).toHaveLength(2);
    expect(w.nodes.slice(9).map((n) => [n.id, n.branch, n.parent])).toEqual([["n010", "trunk", "n009"], ["n011", "b1", "n010"], ["n012", "b1", "n011"]]);
    // The second reading starts from the first promoted node's own billed final last frame.
    const framed = readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { label: string; frame: { path: string } });
    expect(framed.map((r) => [r.label, r.frame.path])).toEqual([
      ["witness", "world/frames/n010-billed-final-0-last.png"],
      ["witness", "world/frames/n011-billed-final-0-last.png"],
    ]);
    expect(t.rw().creates).toHaveLength(2);
    expect(rowOf(t, b)).toEqual({ status: "promoted", promoted_as: "n012" });
    expect(t.out.join("\n")).toContain('branch b1 "Room" will open at n010');
    expect(t.out.filter((l) => l.includes("will open at"))).toHaveLength(1);
  });

  it("finds a Room made earlier by engine branch new, whatever its id", async () => {
    const t = await setup();
    expect(await main(["branch", "new", "--name", "Other", "--from", "n010"], t.deps)).toBe(0);
    expect(await main(["branch", "new", "--name", "Room", "--from", "n010"], t.deps)).toBe(0);
    const id = seedRow(t, 1);
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(0);
    const w = t.read();
    expect(w.branches.map((b) => b.name)).toEqual(["trunk", "Other", "Room"]);
    expect(w.nodes.find((n) => n.id === "n011")?.branch).toBe("b2");
  });
});

describe("engine witness: refusals", () => {
  it("refuses a row that is not done, with a plain error, and touches nothing", async () => {
    const t = await setup();
    const before = readFileSync(t.worldFile, "utf8");
    const id = seedRow(t, 1, { status: "rendering", wished_status: "running", billed_status: "pending" });
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain('v001 is "rendering": only a wish whose drafts have finished ("done") can be promoted.');
    expect(t.calls()).toBe(0);
    expect(t.runways()).toBe(0);
    expect(readFileSync(t.worldFile, "utf8")).toBe(before);
    expect(rowOf(t, id).status).toBe("rendering");
  });

  it("refuses a done row whose lanes have not both finished", async () => {
    const t = await setup();
    const id = seedRow(t, 1, { billed_status: "running" });
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("a draft lane has not finished (wished succeeded, billed running)");
    expect(t.calls()).toBe(0);
  });

  it("refuses a row that is already promoted, before any paid call", async () => {
    const t = await setup();
    const id = seedRow(t, 1, { status: "promoted", promoted_as: "n011" });
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("v001 is already promoted (as n011).");
    expect(t.calls()).toBe(0);
    expect(t.runways()).toBe(0);
    expect(t.read().nodes).toHaveLength(10);
  });

  it("refuses a row that is not in that stage's room", async () => {
    const t = await setup();
    const id = seedRow(t, 1, {}, "Let it snow.", "onewishdubplate-room");
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("v001 is not in the staging room.");
    expect(await main(["witness", id, "--stage", "production", ...GO], t.deps)).toBe(0);
    expect(rowOf(t, id, "onewishdubplate-room")).toEqual({ status: "promoted", promoted_as: "n011" });
  });

  it("without --yes prints the estimate, exits 3, and makes no network call at all", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    expect(await main(WITNESS(id), t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("estimate ~120 credits");
    expect(t.err.join("\n")).toContain("Refusing to spend without --yes");
    expect(t.f.calls).toEqual([]);
    expect(t.calls()).toBe(0);
    expect(t.runways()).toBe(0);
    expect(rowOf(t, id).status).toBe("done");
  });

  it("refuses an estimate over --max-credits, again before any call", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    expect(await main(WITNESS(id, "--yes", "--max-credits", "100"), t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("Refusing: the estimate is over --max-credits 100.");
    expect(t.f.calls).toEqual([]);
    expect(t.calls()).toBe(0);
    expect(await main(WITNESS(id, "--yes", "--max-credits", "nope"), t.deps)).toBe(2);
  });

  it("is a usage error without a stage, with a bad id, or without a terminal", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    expect(await main(["witness", id, ...GO], t.deps)).toBe(2);
    expect(await main(["witness", id, "--stage", "dev", ...GO], t.deps)).toBe(2);
    expect(await main(["witness", "n010", "--stage", "staging", ...GO], t.deps)).toBe(2);
    expect(await main(["witness", "--stage", "staging", ...GO], t.deps)).toBe(2);
    t.deps.interactive = false;
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(2);
    expect(t.err.join("\n")).toContain("readback needs a terminal");
    expect(t.f.calls).toEqual([]);
  });

  it("refuses a banned wish without asking the arbiter, and never prints the word", async () => {
    const t = await setup();
    const id = seedRow(t, 1, {}, "Let it zebrafoo.");
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(2);
    expect(t.calls()).toBe(0);
    expect(t.err.join("\n")).not.toContain("zebrafoo");
    expect(rowOf(t, id).status).toBe("done");
    expect(t.read().branches).toHaveLength(1);
  });

  it("refuses a wish whose word mixes Latin with Cyrillic or Greek, without asking the arbiter", async () => {
    const t = await setup();
    const id = seedRow(t, 1, {}, "Let it r\u0430in.");
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(2);
    expect(t.calls()).toBe(0);
    expect(t.err.join("\n")).toContain("mixes Latin letters with Cyrillic or Greek ones");
    expect(rowOf(t, id).status).toBe("done");
  });

  it("leaves the row, the world and the log untouched when the readback is declined", async () => {
    const t = await setup({ confirm: async () => Promise.reject(new WitnessClosed()) });
    const before = readFileSync(t.worldFile, "utf8");
    const id = seedRow(t, 1);
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("input closed before take; nothing was stamped; v001 is untouched and world.json is unchanged");
    expect(t.calls()).toBe(1); // the arbiter was asked; that is the paid part of a declined readback
    expect(t.runways()).toBe(0);
    expect(readFileSync(t.worldFile, "utf8")).toBe(before); // not even the Room branch
    expect(rowOf(t, id)).toEqual({ status: "done", promoted_as: null });
    expect(t.logLines()).toEqual([]);
    // Nothing remembered: a later run starts from the beginning.
    t.deps.confirm = async () => {};
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(0);
    expect(t.calls()).toBe(2);
  });

  it("stops with a plain error when Cloudflare refuses the lookup", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    t.f.fail["POST /d1/database/"] = 403;
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("Cloudflare:");
    expect(t.calls()).toBe(0);
    expect(t.runways()).toBe(0);
  });
});

describe("engine witness: the final mark, and carrying on", () => {
  it("an API failure on the mark leaves the row done, says so, and a rerun marks it without asking or spending again", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    const inner = t.f.cf.fetch as typeof fetch;
    let failing = true;
    t.f.cf.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (failing && String(init?.body ?? "").includes("UPDATE visitor_nodes")) {
        return new Response(JSON.stringify({ success: false, result: null, errors: [{ code: 10000 }] }), { status: 403 });
      }
      return await inner(input, init);
    }) as typeof fetch;
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain("v001 is NOT marked promoted in staging");
    expect(t.err.join("\n")).toContain("run the same command again");
    expect(rowOf(t, id)).toEqual({ status: "done", promoted_as: null });
    expect(t.read().nodes.find((n) => n.id === "n011")?.status).toBe("final"); // the paid work is kept
    expect(t.logLines().map((l) => l.event)).toEqual(["witnessed"]);
    expect(existsSync(join(t.cwd, "web/.world-export/world.json"))).toBe(false);

    failing = false;
    const creates = t.rw().creates.length;
    const calls = t.calls();
    t.out.length = 0;
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(0);
    expect(t.calls()).toBe(calls); // no second arbiter call
    expect(t.rw().creates).toHaveLength(creates); // no second render
    expect(t.read().nodes.filter((n) => n.source === "visitor")).toHaveLength(1);
    expect(t.out.join("\n")).toContain("v001 is already n011 in the world");
    expect(rowOf(t, id)).toEqual({ status: "promoted", promoted_as: "n011" });
    expect(t.logLines().map((l) => l.event)).toEqual(["witnessed", "marked"]);
    expect(existsSync(join(t.cwd, "web/.world-export/world.json"))).toBe(true);
  });

  it("the mark is guarded: a row that stopped being done meanwhile is refused, not overwritten", async () => {
    const t = await setup();
    const id = seedRow(t, 1);
    const inner = t.f.cf.fetch as typeof fetch;
    t.f.cf.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(init?.body ?? "").includes("UPDATE visitor_nodes")) {
        t.f.db[STAGE]!.prepare("UPDATE visitor_nodes SET status = 'promoted', promoted_as = 'n099' WHERE id = ?").run(id);
      }
      return await inner(input, init);
    }) as typeof fetch;
    expect(await main(WITNESS(id, ...GO), t.deps)).toBe(1);
    expect(t.err.join("\n")).toContain('v001 was not "done" and unpromoted when the mark ran; nothing was changed');
    expect(rowOf(t, id)).toEqual({ status: "promoted", promoted_as: "n099" });
  });

  it("the mark SQL itself needs status done and no promoted_as", async () => {
    expect(MARK_SQL).toContain("status = 'done'");
    expect(MARK_SQL).toContain("promoted_as IS NULL");
    const t = await setup();
    const id = seedRow(t, 1);
    const db = t.f.db[STAGE]!;
    expect(db.prepare(MARK_SQL).all("n011", id)).toHaveLength(1);
    expect(db.prepare(MARK_SQL).all("n012", id)).toHaveLength(0);
    expect(rowOf(t, id).promoted_as).toBe("n011");
  });

  it("a render that stops leaves the node in the world and the row done; a rerun asks the arbiter nothing", async () => {
    const t = await setup({ outcomes: [OK(), { kind: "failed", failure: "moderation", cost: 0 }] });
    const id = seedRow(t, 1);
    const code = await main(WITNESS(id, ...GO), t.deps);
    expect(code).not.toBe(0);
    expect(t.err.join("\n")).toContain("witness stopped: n011 is in the world but its finals are not all rendered, and v001 is not marked");
    expect(rowOf(t, id).status).toBe("done");
    const node = t.read().nodes.find((n) => n.id === "n011")!;
    expect(node.lanes.wished.final).toBeDefined();
    expect(node.lanes.billed.final).toBeUndefined();
    // The rerun estimates only the lane still to render and never calls the arbiter again.
    const calls = t.calls();
    t.out.length = 0;
    t.err.length = 0;
    await main(WITNESS(id), t.deps);
    expect(t.out.join("\n")).toContain("render billed");
    expect(t.err.join("\n")).toContain("estimate ~60 credits");
    expect(t.calls()).toBe(calls);
  });
});

describe("engine export keeps the email hash out", () => {
  it("refuses a world that carries a visitor hash, and writes nothing", async () => {
    const w = canonical();
    const bad: World = { ...w, nodes: w.nodes.map((n) => ({ ...n, visitor: { email_hash: HASH } })) };
    const t = await setup({ world: bad });
    expect(await main(["export", "--out", "web/.out"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("n010 carry a visitor email hash");
    expect(t.err.join("\n")).not.toContain(HASH);
    expect(existsSync(join(t.cwd, "web/.out/world.json"))).toBe(false);
  });

  it("an exported world with a visitor node has no email_hash key anywhere", async () => {
    const w = canonical();
    const r = apply(w, { branch: "trunk", wish: wish("Let it snow."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "visitor" });
    const t = await setup({ world: w });
    await saveWorld(t.worldFile, { ...r.world, nodes: r.world.nodes.map((n) => (n.id === "n010" ? n : { ...n, lanes: w.nodes[0]!.lanes })) });
    expect(await main(["export", "--out", "web/.out"], t.deps)).toBe(0);
    const text = readFileSync(join(t.cwd, "web/.out/world.json"), "utf8");
    expect(text).not.toContain("email_hash");
    expect(keys(JSON.parse(text))).not.toContain("email_hash");
    expect(JSON.parse(text).nodes.some((n: { source: string }) => n.source === "visitor")).toBe(true);
  });
});

describe("planRender for a promoted visitor wish", () => {
  it("lets a visitor node's final go without a probe (the room's draft was the preview); a seed node still needs one", () => {
    const w = canonical();
    const r = apply(w, { branch: "trunk", wish: wish("Let it snow."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "visitor" });
    const visitor = planRender(r.world, r.node.id, "billed", "final", false);
    expect(visitor).toMatchObject({ kind: "final", seconds: 5, regen: 0, frameIn: "world/frames/n010-billed-final-0-last.png" });
    const s = apply(w, { branch: "trunk", wish: wish("Let it snow."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "seed" });
    expect(() => planRender(s.world, s.node.id, "billed", "final", false)).toThrow("needs its probe on the billed lane before its final (D12)");
  });
});
