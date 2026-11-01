import { describe, expect, it } from "vitest";
import { ArbiterOut } from "../src/schema.ts";
import { ARBITER_JSON_SCHEMA } from "../src/strict-schema.ts";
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
