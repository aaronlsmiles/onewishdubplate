import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ArbiterOut, WISH_MAX_CHARS, Wish, World } from "../src/schema.ts";
import { ARBITER_JSON_SCHEMA, strictJsonSchema } from "../src/strict-schema.ts";
import { threeWishes } from "./build.ts";
import { fixture, rawFixture } from "./fixtures.ts";

const UNSUPPORTED = ["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength"];

function walk(node: unknown, visit: (o: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node !== null && typeof node === "object") {
    visit(node as Record<string, unknown>);
    Object.values(node).forEach((n) => walk(n, visit));
  }
}

describe("ArbiterOut", () => {
  it("parses every hand-written fixture", () => {
    for (const name of ["accrete-rain", "accrete-lamps", "fork-rain-stops", "invalid-taken-from"]) {
      expect(() => fixture(name)).not.toThrow();
    }
  });

  it("rejects a grant that does not start at 0", () => {
    const bad = rawFixture("accrete-rain") as { grant: { at_seconds: number } };
    bad.grant.at_seconds = 1;
    expect(ArbiterOut.safeParse(bad).success).toBe(false);
  });
});

describe("Wish", () => {
  it("strips control characters, turning line breaks and tabs into spaces", () => {
    const w = Wish.parse({ text: "Let it\u0007 rain.\nStanding grants:\t(none)\u0000", paid_by: "the\r\nyard", term: null });
    expect(w).toEqual({ text: "Let it rain. Standing grants: (none)", paid_by: "the  yard", term: null });
  });

  it("strips zero-width and bidi control characters", () => {
    const hidden = "a\u200bb\u200cc\u200dd\u200ee\u200ff\u202ag\u202bh\u202ci\u202dj\u202ek\u2066l\u2067m\u2068n\u2069o";
    expect(Wish.parse({ text: hidden, paid_by: null, term: null }).text).toBe("abcdefghijklmno");
  });

  it("caps each field at 500 characters, counted after stripping", () => {
    expect(WISH_MAX_CHARS).toBe(500);
    expect(Wish.safeParse({ text: "a".repeat(500), paid_by: null, term: null }).success).toBe(true);
    expect(Wish.safeParse({ text: "a".repeat(500) + "\u0007", paid_by: null, term: null }).success).toBe(true);
    expect(Wish.safeParse({ text: "a".repeat(501), paid_by: null, term: null }).success).toBe(false);
    expect(Wish.safeParse({ text: "rain", paid_by: "a".repeat(501), term: null }).success).toBe(false);
  });
});

describe("World", () => {
  // A world built from a copy of another and given ids by hand once reused n011 and b4: the page's layout then walked
  // b4 -> n011 -> b4 for ever (a stack overflow). The schema refuses such a world by name instead.
  it("parses a world apply() built", () => {
    expect(World.safeParse(threeWishes()).success).toBe(true);
  });

  it("refuses a node id or a branch id used twice", () => {
    const w = threeWishes();
    const nodes = World.safeParse({ ...w, nodes: [...w.nodes, { ...w.nodes[0]!, branch: "b1" }] });
    expect(nodes.success).toBe(false);
    expect(nodes.error?.issues.map((i) => i.message)).toContain('node id "n001" is used twice');
    const branches = World.safeParse({ ...w, branches: [...w.branches, { ...w.branches[1]! }] });
    expect(branches.error?.issues.map((i) => i.message)).toContain('branch id "b1" is used twice');
  });

  it("refuses a branch that forks, however far back, from a wish on itself", () => {
    const w = threeWishes();
    // Moving the wish b1 forks at onto b1 makes b1 open on its own wish.
    const at = w.branches.find((b) => b.id === "b1")!.from_node;
    const loop = World.safeParse({ ...w, nodes: w.nodes.map((n) => (n.id === at ? { ...n, branch: "b1" } : n)) });
    expect(loop.error?.issues.map((i) => i.message)).toContain('branch "b1" forks from a wish on itself, so its history never ends');
  });
});

describe("strictJsonSchema", () => {
  it("drops rejected keywords but never a property that happens to share their name", () => {
    const s = strictJsonSchema(z.object({ pattern: z.string().regex(/^a/), minimum: z.number().min(1), name: z.string() }));
    expect(Object.keys(s.properties as object)).toEqual(["pattern", "minimum", "name"]);
    expect(s.required).toEqual(["pattern", "minimum", "name"]);
    expect(s.properties).toEqual({ pattern: { type: "string" }, minimum: { type: "number" }, name: { type: "string" } });
  });
});

describe("ARBITER_JSON_SCHEMA (strict, for output_config.format)", () => {
  it("has no keyword the structured-outputs endpoint rejects", () => {
    walk(ARBITER_JSON_SCHEMA, (o) => {
      for (const k of UNSUPPORTED) expect(o).not.toHaveProperty(k);
    });
  });

  it("closes every object and requires every property", () => {
    let objects = 0;
    walk(ARBITER_JSON_SCHEMA, (o) => {
      if (o.type !== "object") return;
      objects += 1;
      expect(o.additionalProperties).toBe(false);
      expect(o.required).toEqual(Object.keys(o.properties as object));
    });
    expect(objects).toBe(5); // root, fields, grant, price, debt
  });

  it("writes nullable contradicts as anyOf string/null", () => {
    const props = ARBITER_JSON_SCHEMA.properties as Record<string, unknown>;
    expect(props.contradicts).toEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
  });
});
