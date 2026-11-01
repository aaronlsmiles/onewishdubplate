import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LAWS_PATH = fileURLToPath(new URL("../../laws.md", import.meta.url));

/** The genesis frame in one line (round 0 is text only; sub-plan B may describe later frames). */
export const GENESIS_FRAME_LINE =
  "An ink line drawing of a railway yard: grey sky, a track running away, two trains, overhead wires and poles, low buildings.";

/** Taste lives here, never in the laws. Round-0 edits go in this list. */
export const HOUSE_RULES = [
  "Write in the ink world the frame shows: its own objects, its line art, its light.",
  "The price must be found in the wish's own words or in a standing grant. Copy the exact words you took it from into price.taken_from.",
  "Never invent a character. If the wish names a payer who is not in the frame or the standing grants, the price goes to the nearest thing instead, and the reading says so.",
  "grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame, under 900 characters, with no text on screen and no names.",
  "grant.at_seconds is always 0. price.at_seconds is the whole second, from 1 to 4, at which the price becomes visible.",
  "A wish that cannot be true next to a standing grant is a fork: verdict \"fork\", and contradicts is that grant's id. Otherwise verdict is \"accrete\" and contradicts is null.",
  "Blank fields read as nearest and forever: fields.paid_by is \"nearest\", fields.term is \"forever\", and the reading says so.",
  "A named term means once: debt.kind is \"once\", the charge is paid once and the grant ends; fields.term holds the term, and the grant is not a standing grant for any later wish, so no later wish can contradict it. A blank term means forever: fields.term is \"forever\" and debt.kind is \"standing\"; the grant stands and its charge is billed again at every later wish. fields.term is \"forever\" exactly when debt.kind is \"standing\".",
  "reasoning is the log shown beside the decision: why this price, why this verdict, in plain sentences.",
];

export function loadLaws(path: string = LAWS_PATH): string {
  return readFileSync(path, "utf8");
}

export function systemText(laws: string): string {
  return `${laws.trimEnd()}\n\nHouse rules\n${HOUSE_RULES.map((r) => `- ${r}`).join("\n")}\n`;
}

/** The cached system block: byte-stable, nothing per-request in it. */
export function systemBlock(laws: string) {
  return [{ type: "text" as const, text: systemText(laws), cache_control: { type: "ephemeral" as const } }];
}
