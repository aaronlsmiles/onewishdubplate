import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import { Wish } from "./schema.ts";

export const Seed = z.object({
  id: z.string(),
  text: z.string(),
  paid_by: z.string().nullable(),
  term: z.string().nullable(),
  role: z.string(),
  expect: z.enum(["accrete", "fork"]),
});
export type Seed = z.infer<typeof Seed>;

export const SeedsFile = z.object({ version: z.literal(1), seeds: z.array(Seed).min(1) });

export function loadSeeds(path: string): Seed[] {
  return SeedsFile.parse(parse(readFileSync(path, "utf8"))).seeds;
}

/** Only the wish form's fields reach the arbiter; role and expect never do. */
export function seedWish(s: Seed): Wish {
  return Wish.parse({ text: s.text, paid_by: s.paid_by, term: s.term });
}
