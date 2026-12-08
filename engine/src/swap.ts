/**
 * P62's frame swap, the pure half: the four strings it replaces, the register-word scan, its own
 * spend log and stop, and where its clips go. The CLI half is cmdSwapAsk / cmdSwapRender in cli.ts.
 */
import { z } from "zod";
import { bannedHits } from "./banned.ts";
import { PNG_SIGNATURE } from "./frames.ts";
import type { HouseRuleOverrides } from "./laws.ts";
import { submitRefused } from "./runway.ts";
import type { SpendRow } from "./runway.ts";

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

/** The registration allows a failed or refused render this many retries with the same seed. */
export const SWAP_MAX_RETRIES = 2;

export interface EarlierCall {
  call_id: string;
  /** True only when the log proves no billable task is running: a refused submit, or a task that ended FAILED or CANCELLED with no output. */
  failed: boolean;
  /** How the call ended, in the words the retry line quotes. */
  ended: string;
  /**
   * True when every refusal was Runway's HTTP 400 for an empty account balance. Such a call says
   * nothing about the request, so it is not one of the clip's retries (P62 registration §16, 8 Dec 2026).
   */
  balance: boolean;
}

export interface ClipHistory {
  /** Calls whose pre row wrote the clip, in log order. */
  calls: EarlierCall[];
  /** Rows that wrote the clip but belong to no such call (the studio's fetch rows). */
  stray: SpendRow[];
}

/** Runway's refusal when the account's balance cannot pay for the task. */
const BALANCE_REFUSAL = /do not have enough credits/i;

function classifyCall(rows: readonly SpendRow[]): Omit<EarlierCall, "call_id"> {
  const ofEvent = (e: string) => rows.filter((r) => r.event === e);
  const submitErrors = ofEvent("submit_error");
  const finals = ofEvent("final");
  const refusedSubmit = submitErrors.length > 0 && submitErrors.every((r) => submitRefused(r.status)) && ofEvent("created").length === 0;
  const failedTask =
    finals.length > 0 &&
    finals.every((r) => (r.status === "FAILED" || r.status === "CANCELLED") && (r.output_path === null || r.output_path === undefined));
  // A timeout or poll error means the task may still be running, whatever else the call logged.
  const unsettled = ofEvent("timeout").length > 0 || ofEvent("poll_error").length > 0;
  const status = (r: SpendRow) => (typeof r.status === "number" ? `HTTP ${r.status}` : String(r.status));
  if (refusedSubmit && !failedTask && !unsettled) {
    const balance = submitErrors.every((r) => r.status === 400 && typeof r.error === "string" && BALANCE_REFUSAL.test(r.error));
    return { failed: true, balance, ended: `refused at submit (${status(submitErrors[0]!)}${balance ? ", not enough credits" : ""})` };
  }
  if (failedTask && !refusedSubmit && !unsettled) {
    const f = finals[0]!;
    return { failed: true, balance: false, ended: `${String(f.status)}${typeof f.failure_code === "string" ? ` (${f.failure_code})` : ""}` };
  }
  return { failed: false, balance: false, ended: "not known to have failed" };
}

/**
 * Splits the spend-log rows that wrote one clip into calls and strays. `writes` says which rows name
 * the clip; a call's other rows are found by call_id, since only its pre row names the path.
 */
export function clipHistory(rows: readonly SpendRow[], writes: (r: SpendRow) => boolean): ClipHistory {
  const named = rows.filter(writes);
  const calls: EarlierCall[] = [];
  const ids = new Set<string>();
  for (const r of named) {
    if (r.event !== "pre" || typeof r.call_id !== "string" || ids.has(r.call_id)) continue;
    ids.add(r.call_id);
    calls.push({ call_id: r.call_id, ...classifyCall(rows.filter((x) => x.call_id === r.call_id)) });
  }
  const stray = named.filter((r) => !(typeof r.call_id === "string" && ids.has(r.call_id)));
  return { calls, stray };
}
