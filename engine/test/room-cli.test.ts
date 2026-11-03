/** R1 item 11: engine room hide (Aaron's takedown of a visitor's wish), against fake-cf. No network, no paid call. */
import { describe, expect, it } from "vitest";
import { fakeCf } from "./fake-cf.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { HIDE_SQL } from "../src/promote.ts";
import { BANNED, clock } from "./fixtures.ts";

const STAGING = "onewishdubplate-room-staging";
const KEY = (id: string, lane: string) => `onewishdubplate/room-staging/${id}-${lane}-${"c".repeat(32)}.mp4`;

function setup() {
  const f = fakeCf();
  const sql: string[] = [];
  const inner = f.cf.fetch as typeof fetch;
  f.cf.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (init?.body) sql.push(String((JSON.parse(String(init.body)) as { sql?: string }).sql ?? ""));
    return await inner(input, init);
  }) as typeof fetch;
  const out: string[] = [];
  const err: string[] = [];
  let paid = 0;
  const deps: CliDeps = {
    cwd: "/nonexistent",
    client: () => {
      paid += 1;
      throw new Error("no arbiter here");
    },
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {},
    loadBanned: () => BANNED,
    interactive: false,
    runway: () => {
      paid += 1;
      throw new Error("no runway here");
    },
    download: async () => {},
    cf: () => f.cf,
  };
  const seed = (seq: number, status: string, over: Record<string, string | null> = {}) => {
    const id = `v${String(seq).padStart(3, "0")}`;
    const row: Record<string, string | number | null> = {
      id, seq, email_hash: "ab".repeat(32), created_ms: 1, reading_day: "2026-11-03", status, lane_head_seq: 0, wish_json: "{}", arbiter_json: "{}",
      wished_clip_key: KEY(id, "wished"), billed_clip_key: KEY(id, "billed"), ...over,
    };
    const cols = Object.keys(row);
    f.db[STAGING]!.prepare(`INSERT INTO visitor_nodes (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(...(Object.values(row) as never[]));
    return id;
  };
  const statusOf = (id: string) => (f.db[STAGING]!.prepare("SELECT status FROM visitor_nodes WHERE id = ?").get(id) as { status: string } | undefined)?.status;
  return { f, sql, out, err, deps, seed, statusOf, paid: () => paid };
}
const HIDE = (id: string, ...more: string[]) => ["room", "hide", id, "--stage", "staging", ...more];

describe("engine room hide", () => {
  it("moves a done row to hidden through the API, prints its R2 keys and the next two steps", async () => {
    const t = setup();
    const id = t.seed(1, "done");
    expect(await main(HIDE(id, "--yes"), t.deps)).toBe(0);
    expect(t.statusOf(id)).toBe("hidden");
    expect(t.sql).toContain(HIDE_SQL);
    const said = t.out.join("\n");
    expect(said).toContain(`${id} is hidden in staging`);
    expect(said).toContain(`  ${KEY(id, "wished")}\n  ${KEY(id, "billed")}`);
    expect(said).toContain(`tools/media.py room-delete ${KEY(id, "wished")} ${KEY(id, "billed")}`);
    expect(said).toContain("3600 s");
    expect(said).not.toContain("ab".repeat(32));
    expect(t.err).toEqual([]);
    expect(t.paid()).toBe(0);
  });

  it("hides a promoted or rendering row too, and says a promoted one's canonical node is untouched", async () => {
    const t = setup();
    const p = t.seed(1, "promoted", { promoted_as: "n011" });
    const r = t.seed(2, "rendering", { wished_clip_key: null, billed_clip_key: null });
    expect(await main(HIDE(p, "--yes"), t.deps)).toBe(0);
    expect(t.out.join("\n")).toContain("It was promoted as n011. That canonical node is untouched");
    t.out.length = 0;
    expect(await main(HIDE(r, "--yes"), t.deps)).toBe(0);
    expect(t.out.join("\n")).toContain("It has no drafts in R2");
    expect([t.statusOf(p), t.statusOf(r)]).toEqual(["hidden", "hidden"]);
  });

  it("refuses without --yes, before any API call", async () => {
    const t = setup();
    const id = t.seed(1, "done");
    expect(await main(HIDE(id), t.deps)).toBe(3);
    expect(t.err).toEqual(["Refusing without --yes."]);
    expect(t.sql).toEqual([]);
    expect(t.statusOf(id)).toBe("done");
  });

  it("changes nothing for a row in any other status, a hidden one or a missing one, and says which", async () => {
    const t = setup();
    for (const [seq, status] of [[1, "read"], [2, "taken"], [3, "left"], [4, "failed"]] as const) {
      const id = t.seed(seq, status);
      t.err.length = 0;
      expect(await main(HIDE(id, "--yes"), t.deps)).toBe(1);
      expect(t.err).toEqual([`${id} is "${status}": only a wish that is done, promoted, rendering can be hidden. Nothing was changed.`]);
      expect(t.statusOf(id)).toBe(status);
    }
    t.err.length = 0;
    expect(await main(HIDE("v099", "--yes"), t.deps)).toBe(1);
    expect(t.err).toEqual(["v099 is not in the staging room."]);
  });

  it("on an already-hidden row changes nothing and still prints its keys and the steps (a rerun after a crash)", async () => {
    const t = setup();
    const id = t.seed(5, "hidden", { promoted_as: "n012" });
    const before = t.sql.length;
    expect(await main(HIDE(id, "--yes"), t.deps)).toBe(0);
    expect(t.err).toEqual([]);
    const said = t.out.join("\n");
    expect(said).toContain(`${id} is already hidden in staging. Nothing was changed.`);
    expect(said).toContain("It was promoted as n012.");
    expect(said).toContain(`  ${KEY(id, "wished")}\n  ${KEY(id, "billed")}`);
    expect(said).toContain(`tools/media.py room-delete ${KEY(id, "wished")} ${KEY(id, "billed")}`);
    expect(said).toContain(`--row ${id} --stage`);
    expect(said).not.toContain("ab".repeat(32));
    expect(t.statusOf(id)).toBe("hidden");
    expect(t.sql.slice(before)).toEqual([HIDE_SQL, expect.stringContaining("SELECT id, status, promoted_as")]);
    expect(t.paid()).toBe(0);
  });

  it("after hiding a rendering row, points at the row sweep for a late draft", async () => {
    const t = setup();
    const id = t.seed(6, "rendering", { wished_clip_key: null, billed_clip_key: null });
    expect(await main(HIDE(id, "--yes"), t.deps)).toBe(0);
    expect(t.out.join("\n")).toContain(`room-delete --row ${id} --stage <staging|production>`);
    const done = t.seed(7, "done");
    t.out.length = 0;
    expect(await main(HIDE(done, "--yes"), t.deps)).toBe(0);
    expect(t.out.join("\n")).toContain(`with --row ${done} --stage <staging|production> in place of the keys`);
  });

  it("refuses a bad id or stage as usage, and reports an API failure in one line", async () => {
    const t = setup();
    for (const argv of [["room", "hide", "n010", "--stage", "staging", "--yes"], ["room", "hide", "v001", "--stage", "dev", "--yes"], ["room", "hide", "--yes"]]) {
      expect(await main(argv, t.deps)).toBe(2);
    }
    t.seed(1, "done");
    t.f.fail["POST /d1/database/"] = 500;
    t.err.length = 0;
    expect(await main(HIDE("v001", "--yes"), t.deps)).toBe(1);
    expect(t.err).toHaveLength(1);
    expect(t.err[0]).toMatch(/^Cloudflare: /);
    expect(t.statusOf("v001")).toBe("done");
  });
});
