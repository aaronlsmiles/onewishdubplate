/** Laws and house rules, pure (no node:*, no process). laws-node.ts reads laws.md for the CLI. */

/**
 * The genesis frame in one line: the Frame line of every text-only request (seeds run, round 0), and the
 * caption of the genesis image when a wish is shown its start frame (sub-plan B3).
 */
export const GENESIS_FRAME_LINE =
  "An ink line drawing of a railway yard: grey sky, a track running away, two trains, overhead wires and poles, low buildings.";

/** Taste lives here, never in the laws. Round-0 edits go in this list. */
export const HOUSE_RULES = [
  "Write in the ink world the frame shows: its own objects, its line art, its light.",
  "The price must be found in the wish's own words or in a standing grant. Copy the exact words you took it from into price.taken_from.",
  "Never invent a character. If the wish names a payer who is not in the frame, the price goes to the nearest thing instead, and the reading says so.",
  "grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame: the frame you are shown, before this wish. grant.prompt shows the grant arriving. price.prompt shows the same grant arriving in the same way and then, from price.at_seconds, the price taking hold; it never describes the grant as already there at the start. Both are under 900 characters, with no text on screen and no names.",
  "End both video prompts with the sentence \"No text on screen.\"",
  "You are shown the frame this wish starts from. Draw only what it shows, naming its objects as they look there. A standing grant or price that the frame does not show stays out of both prompts; the ledger still counts it. If the wish, or the price you take, names something as already there that the frame does not show (not what the grant itself brings), show it through what the frame does show (its traces, its marks, what stands where it would be) and say so in reasoning; never paint the missing thing in.",
  "The price is a visible change to something the wish names or the frame shows, which the grant alone does not have: something taken, broken, emptied, worn or burned away, which a viewer can point to in the last frame. Never a slowing, a stillness, a settling, or the grant simply carrying on.",
  "grant.at_seconds is always 0. price.at_seconds is 1 or 2: the whole second at which the price starts to take hold.",
  "price.prompt says in words when the price takes hold, for example 'after one second' or 'after two seconds', matching price.at_seconds.",
  "The grant arrives within the first second in both prompts, so a two-second clip shows it whole.",
  "A wish that cannot be true next to a standing grant is a fork: verdict \"fork\", and contradicts is that grant's id. Otherwise verdict is \"accrete\" and contradicts is null.",
  "When a wish contradicts more than one standing grant, name the most direct one in contradicts and list the others in reasoning.",
  "Blank fields read as nearest and forever: fields.paid_by is \"nearest\", fields.term is \"forever\", and the reading says so.",
  "If the wish's own words name who pays or for how long, copy that into fields.paid_by / fields.term; only a wish that says neither reads as \"nearest\" / \"forever\".",
  "A named term means once: debt.kind is \"once\", the charge is paid once and the grant ends; fields.term holds the term, and the grant is not a standing grant for any later wish, so no later wish can contradict it. A blank term means forever: fields.term is \"forever\" and debt.kind is \"standing\"; the grant stands and its charge is billed again at every later wish. fields.term is \"forever\" exactly when debt.kind is \"standing\".",
  "reasoning is the log shown beside the decision: why this price, why this verdict, in plain sentences.",
  "Do not state ledger numbers in reasoning; the code counts them.",
  "Do not mention the witness mode in reading or anywhere else.",
];

/** The house rules a caller may replace, numbered from 1 as laws.md and the plan count them. */
export type HouseRuleOverrides = Partial<Record<1 | 4 | 6, string>>;
const REPLACEABLE = new Set(["1", "4", "6"]);

/** HOUSE_RULES with rules 1, 4 and 6 replaced where given; a fresh array, so the constant never changes. */
export function houseRules(overrides: HouseRuleOverrides = {}): string[] {
  const rules = [...HOUSE_RULES];
  for (const [k, v] of Object.entries(overrides)) {
    if (!REPLACEABLE.has(k)) throw new Error(`only house rules 1, 4 and 6 can be replaced, not ${k}`);
    if (typeof v !== "string" || v.trim() === "") throw new Error(`house rule ${k} is empty`);
    rules[Number(k) - 1] = v;
  }
  return rules;
}

export function systemText(laws: string, overrides: HouseRuleOverrides = {}): string {
  return `${laws.trimEnd()}\n\nHouse rules\n${houseRules(overrides).map((r) => `- ${r}`).join("\n")}\n`;
}

/** The cached system block: byte-stable, nothing per-request in it. */
export function systemBlock(laws: string, overrides: HouseRuleOverrides = {}) {
  return [{ type: "text" as const, text: systemText(laws, overrides), cache_control: { type: "ephemeral" as const } }];
}
