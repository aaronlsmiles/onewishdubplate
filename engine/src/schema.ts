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
  /** The node's witnessed_at when the clip was rendered or adopted: the answer it shows (sub-plan B2). */
  answer_at: z.string().optional(),
});
export type Clip = z.infer<typeof Clip>;

export const Lane = z.object({
  frame_in: z.string(),
  probe: Clip.optional(),
  final: Clip.optional(),
  frame_out: z.string().optional(),
});
export type Lane = z.infer<typeof Lane>;

/**
 * Line breaks, tabs and every space separator (\p{Zs}: the hair and narrow no-break spaces among them, which look like no
 * space at all) become a plain U+0020, as does the blank braille pattern (U+2800); every other control character (C0, DEL, C1) is removed, and so is every format
 * character (\p{Cf}: zero-width and bidi controls, the soft hyphen, the BOM, tag characters) and every default-ignorable
 * code point (joiners, variation selectors, the Hangul fillers), so stored and shown text never hides one.
 *
 * One exception keeps an emoji whole: a zero-width joiner (U+200D) stays between two emoji (a family, a profession, a
 * rainbow flag), and a variation selector (U+FE0E, U+FE0F) stays on the emoji it follows (a heart in colour) or on the
 * keycap base before U+20E3. Between letters, or beside anything else, they are removed like the rest; `foldForMatch`
 * (banned.ts) strips them all, so the banned list reads the text without them either way.
 */
export function stripControls(s: string): string {
  const cps = Array.from(s.replace(/[\t\n\v\f\r\u2028\u2029\u2800\p{Zs}]/gu, " "));
  let out = "";
  let last = "";
  cps.forEach((c, i) => {
    if (c === ZWJ) {
      if (!endsEmoji(last) || !startsEmoji(cps[i + 1])) return;
    } else if (c === VS15 || c === VS16) {
      const keycap = KEYCAP_BASE.test(last) && cps[i + 1] === KEYCAP;
      if (!(EMOJI_BASE.test(last) || keycap)) return;
    } else if (CLEANED.test(c)) {
      return;
    }
    out += c;
    last = c;
  });
  return out;
}

const ZWJ = "\u200d";
const VS15 = "\ufe0e";
const VS16 = "\ufe0f";
const KEYCAP = "\u20e3";
const CLEANED = /[\u0000-\u001f\u007f-\u009f\p{Cf}\p{Default_Ignorable_Code_Point}]/u;
/** What a variation selector may follow. */
const EMOJI_BASE = /^\p{Extended_Pictographic}$/u;
const KEYCAP_BASE = /^[0-9#*]$/;
/** What a joiner may follow: an emoji, its modifier, a flag letter, a variation selector or keycap that was kept. */
const endsEmoji = (c: string): boolean => /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\ufe0e\ufe0f\u20e3]$/u.test(c);
/** What a joiner may lead into: an emoji or a flag letter. */
const startsEmoji = (c: string | undefined): boolean => c !== undefined && /^[\p{Extended_Pictographic}\p{Regional_Indicator}]$/u.test(c);

export const WISH_MAX_CHARS = 500;

const WishField = z.string().transform(stripControls).pipe(z.string().max(WISH_MAX_CHARS));

/** The wish form. Each field is stripped of control characters, then capped at 500 characters. */
export const Wish = z.object({
  text: WishField,
  paid_by: WishField.nullable(),
  term: WishField.nullable(),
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

/** Ids are keys: one used twice, or a branch that forks (however far back) from a wish on itself, would send every walk
 *  over the tree round for ever. A world like that is refused here, by name, rather than as a stack overflow later. */
export const World = z
  .object({
    version: z.literal(1),
    slug: z.literal("onewishdubplate"),
    genesis: Genesis,
    branches: z.array(Branch),
    nodes: z.array(Node),
  })
  .superRefine((w, ctx) => {
    const twice = (kind: string, ids: string[]) => {
      const seen = new Set<string>();
      for (const id of ids) {
        if (seen.has(id)) ctx.addIssue({ code: "custom", message: `${kind} id "${id}" is used twice` });
        seen.add(id);
      }
    };
    twice("node", w.nodes.map((n) => n.id));
    twice("branch", w.branches.map((b) => b.id));
    const branchOfNode = new Map(w.nodes.map((n) => [n.id, n.branch]));
    const fromOf = new Map(w.branches.map((b) => [b.id, b.from_node]));
    for (const b of w.branches) {
      const walked = new Set<string>();
      for (let at: string | undefined = b.id; at !== undefined; ) {
        if (walked.has(at)) {
          ctx.addIssue({ code: "custom", message: `branch "${b.id}" forks from a wish on itself, so its history never ends` });
          break;
        }
        walked.add(at);
        const from = fromOf.get(at);
        at = from ? branchOfNode.get(from) : undefined;
      }
    }
  });
export type World = z.infer<typeof World>;

export const ZERO_TOTALS: Totals = { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 };
