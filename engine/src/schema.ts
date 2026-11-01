import { z } from "zod";

export const WitnessMode = z.enum(["readback", "silent"]);
export type WitnessMode = z.infer<typeof WitnessMode>;

export const ArbiterOut = z.object({
  reading: z.string(),
  fields: z.object({ paid_by: z.string(), term: z.string() }),
  verdict: z.enum(["accrete", "fork"]),
  contradicts: z.string().nullable(),
  grant: z.object({ text: z.string(), prompt: z.string(), at_seconds: z.literal(0) }),
  price: z.object({
    text: z.string(),
    taken_from: z.string(),
    prompt: z.string(),
    at_seconds: z.number(),
  }),
  debt: z.object({ kind: z.enum(["once", "standing"]) }),
  reasoning: z.string(),
});
export type ArbiterOut = z.infer<typeof ArbiterOut>;

export const Totals = z.object({
  wishes: z.number().int(),
  standing: z.number().int(),
  charge_wishes: z.number().int(),
  credits: z.number(),
});
export type Totals = z.infer<typeof Totals>;

export const Clip = z.object({
  path: z.string(),
  url: z.string().optional(),
  task_id: z.string(),
  model: z.string(),
  seconds: z.number(),
  seed: z.number().int(),
  credits: z.number(),
  regen: z.number().int(),
});
export type Clip = z.infer<typeof Clip>;

export const Lane = z.object({
  frame_in: z.string(),
  probe: Clip.optional(),
  final: Clip.optional(),
  frame_out: z.string().optional(),
});
export type Lane = z.infer<typeof Lane>;

export const Wish = z.object({
  text: z.string(),
  paid_by: z.string().nullable(),
  term: z.string().nullable(),
});
export type Wish = z.infer<typeof Wish>;

export const Node = z.object({
  id: z.string(),
  branch: z.string(),
  parent: z.string().nullable(),
  order: z.number().int(),
  wish: Wish,
  arbiter: ArbiterOut,
  witnessed_at: z.string(),
  t_grant: z.string(),
  t_price: z.string(),
  lanes: z.object({ wished: Lane, billed: Lane }),
  status: z.enum(["unrendered", "probed", "final"]),
  source: z.enum(["seed", "visitor"]),
  visitor: z.object({ email_hash: z.string() }).optional(),
});
export type Node = z.infer<typeof Node>;

export const Branch = z.object({
  id: z.string(),
  name: z.string(),
  from_node: z.string().nullable(),
  inherited: Totals,
});
export type Branch = z.infer<typeof Branch>;

export const Genesis = z.object({ panel: z.string(), frame: z.string(), mode: WitnessMode });
export type Genesis = z.infer<typeof Genesis>;

export const World = z.object({
  version: z.literal(1),
  slug: z.literal("onewishdubplate"),
  genesis: Genesis,
  branches: z.array(Branch),
  nodes: z.array(Node),
});
export type World = z.infer<typeof World>;

export const ZERO_TOTALS: Totals = { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 };
