/**
 * P62's frame swap, the pure half: the four strings it replaces, the register-word scan, its own
 * spend log and stop, and where its clips go. The CLI half is cmdSwapAsk / cmdSwapRender in cli.ts.
 */
import { z } from "zod";
import { bannedHits } from "./banned.ts";
import { PNG_SIGNATURE } from "./frames.ts";
import type { HouseRuleOverrides } from "./laws.ts";

/** Kept apart from P02's runs/ log and its 7,000 stop: P62 is budgeted on its own. */
export const P62_SPEND_LOG = "p62/runs/runway-calls.jsonl";
export const P62_HARD_STOP_CREDITS = 4300;
export const SWAP_DIR = "p62/runs";
export const SWAP_LANE = "billed" as const;
export const SWAP_KIND = "probe" as const;
/** The pinned genesis crop's size: every arm's frame is cropped the same way before it is rendered. */
export const SWAP_FRAME = { width: 1280, height: 720 } as const;

const Line = z.string().refine((s) => s.trim() !== "", "empty");
export const SwapStrings = z
  .object({
    version: z.literal(1),
    genesis_caption: Line,
    house_rules: z.object({ "1": Line, "4": Line, "6": Line }).strict(),
  })
  .strict();
export type SwapStrings = z.infer<typeof SwapStrings>;

export function overridesOf(s: SwapStrings): HouseRuleOverrides {
  return { 1: s.house_rules["1"], 4: s.house_rules["4"], 6: s.house_rules["6"] };
}

// Whole words; each stem with the forms a prompt is likely to use.
const REGISTER = new RegExp(
  "\\b(" +
    [
      "ink(?:s|ed|y|ing)?",
      "line(?:s|d|work|art)?",
      "drawings?",
      "photo(?:s|graph(?:s|ic|y)?|real(?:istic)?|graphed)?",
      "painted|paintings?|painterly",
      "sketch(?:es|ed|y|ing)?",
      "(?:cross)?hatch(?:ing|ed|es)?",
    ].join("|") +
    ")\\b",
  "giu",
);

export function registerHits(text: string): string[] {
  return [...text.matchAll(REGISTER)].map((m) => m[1]!.toLowerCase());
}

export interface StringHit {
  field: string;
  kind: "register" | "banned";
  words: string[];
}

export function checkStrings(s: SwapStrings, banned: readonly RegExp[]): StringHit[] {
  const fields: [string, string][] = [
    ["genesis_caption", s.genesis_caption],
    ["house_rules.1", s.house_rules["1"]],
    ["house_rules.4", s.house_rules["4"]],
    ["house_rules.6", s.house_rules["6"]],
  ];
  const hits: StringHit[] = [];
  for (const [field, text] of fields) {
    const reg = registerHits(text);
    if (reg.length) hits.push({ field, kind: "register", words: reg });
    // Banned words are reported by count only: the list's own words never go into a log or a terminal.
    const ban = bannedHits(text, banned);
    if (ban.length) hits.push({ field, kind: "banned", words: ban.map(() => "[banned]") });
  }
  return hits;
}

const ID = /^[A-Za-z][A-Za-z0-9′'_-]{0,15}$/u;
function checkId(what: string, v: string): void {
  if (!ID.test(v)) throw new Error(`${what} must be a short id with no slash or dot, not ${JSON.stringify(v)}`);
}
function checkSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error(`seed must be a whole number from 0 to 4294967295, not ${seed}`);
}

export function swapClipPath(arm: string, wish: string, seed: number): string {
  checkId("arm", arm);
  checkId("wish", wish);
  checkSeed(seed);
  return `${SWAP_DIR}/clips/${arm}/${wish}-seed${seed}.mp4`;
}

export function swapLastFramePath(arm: string, wish: string, seed: number): string {
  return swapClipPath(arm, wish, seed).replace(/\.mp4$/, "-last.png");
}

export function pngSize(buf: Buffer): { width: number; height: number } {
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIGNATURE) || buf.toString("latin1", 12, 16) !== "IHDR") {
    throw new Error("not a PNG");
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
