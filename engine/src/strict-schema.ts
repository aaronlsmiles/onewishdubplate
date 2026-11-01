import { z } from "zod";
import { ArbiterOut } from "./schema.ts";

// Keywords the structured-outputs endpoint does not accept (claude-api skill,
// shared/tool-use-concepts.md, "JSON Schema Limitations"). Range checks live in
// arbiter.ts validate() instead.
const DROP = new Set([
  "$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "multipleOf", "minLength", "maxLength", "pattern", "minItems", "maxItems",
]);

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function strict(node: Json): Json {
  if (Array.isArray(node)) return node.map(strict);
  if (node === null || typeof node !== "object") return node;
  const out: { [k: string]: Json } = {};
  for (const [k, v] of Object.entries(node)) {
    if (DROP.has(k)) continue;
    if (k === "properties" && v !== null && typeof v === "object" && !Array.isArray(v)) {
      // Property names are data, not keywords: keep every one, clean each subschema.
      out[k] = Object.fromEntries(Object.entries(v).map(([name, sub]) => [name, strict(sub)]));
      continue;
    }
    out[k] = strict(v);
  }
  // `type: ["string", "null"]` -> anyOf, the documented form for unions.
  if (Array.isArray(out.type)) {
    const types = out.type;
    delete out.type;
    out.anyOf = types.map((t) => ({ type: t }));
  }
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.required = Object.keys(out.properties);
    out.additionalProperties = false;
  }
  return out;
}

export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return strict(z.toJSONSchema(schema) as Json) as Record<string, unknown>;
}

export const ARBITER_JSON_SCHEMA = strictJsonSchema(ArbiterOut);
