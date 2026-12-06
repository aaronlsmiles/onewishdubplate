import Anthropic from "@anthropic-ai/sdk";
import type { ClientOptions } from "@anthropic-ai/sdk";
import { bannedHits, mixesScripts } from "./banned.ts";
import { systemBlock } from "./laws.ts";
import type { HouseRuleOverrides } from "./laws.ts";
import { ArbiterOut, Wish } from "./schema.ts";
import type { Totals, WitnessMode } from "./schema.ts";
import { ARBITER_JSON_SCHEMA } from "./strict-schema.ts";
import type { StandingGrant } from "./apply.ts";

export const ARBITER_MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
export const MAX_PROMPT_CHARS = 900;

export type ArbiterParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

/** The slice of a Messages response the arbiter reads. The SDK's BetaMessage satisfies it. */
export interface ArbiterResponse {
  model: string;
  stop_reason: string | null;
  stop_details: { category: string | null; explanation?: string | null } | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens: number | null;
    cache_read_input_tokens: number | null;
  };
}

export interface ArbiterClient {
  create(params: ArbiterParams): Promise<ArbiterResponse>;
}

/** SDK retries on connection errors, 408/409/429 and 5xx; set explicitly so the worst case is known. */
export const SDK_MAX_RETRIES = 2;

export function newSdk(opts: ClientOptions = {}): Anthropic {
  return new Anthropic({ maxRetries: SDK_MAX_RETRIES, ...opts });
}

export function anthropicClient(sdk: Anthropic = newSdk()): ArbiterClient {
  return { create: (params) => sdk.beta.messages.create(params) };
}

/**
 * The frame the wish starts from, shown to the arbiter as an image before the text (sub-plan B3).
 * `path` is the frame's repo path, for the logs (with its sha256); only the media type and the
 * base64 data go to the API.
 */
export interface ArbiterFrame {
  path: string;
  media_type: "image/png" | "image/jpeg";
  /** base64 */
  data: string;
}

export interface ArbiterRequest {
  wish: Wish;
  mode: WitnessMode;
  standing: StandingGrant[];
  /** The frame in words; with an image it is the image's caption. */
  frameLine: string;
  totals: Totals;
  /** Absent: the turn is text only (seeds run, round 0, before any frame exists). */
  frame?: ArbiterFrame;
}

export class ArbiterDeclined extends Error {
  readonly category: string | null;
  constructor(category: string | null, explanation: string | null) {
    super(`arbiter declined (category: ${category ?? "none"})${explanation ? `: ${explanation}` : ""}`);
    this.name = "ArbiterDeclined";
    this.category = category;
  }
}

/** The wish itself uses a banned word; no call was made. The message never echoes the word. */
export class WishBanned extends Error {
  constructor() {
    super("this wish uses a word the project keeps out; reword it");
    this.name = "WishBanned";
  }
}

/** True when the wish's text, paid_by or term hits the banned list. */
export function wishIsBanned(wish: Wish, banned: readonly RegExp[]): boolean {
  return [wish.text, wish.paid_by ?? "", wish.term ?? ""].some((t) => bannedHits(t, banned).length > 0);
}

/** A word in the wish mixes Latin letters with Cyrillic or Greek ones; no call was made. The message never echoes it. */
export class WishMixedScript extends Error {
  constructor() {
    super("a word in this wish mixes Latin letters with Cyrillic or Greek ones; write each word in one alphabet");
    this.name = "WishMixedScript";
  }
}

/** True when a word of the wish's text, paid_by or term mixes Latin with Cyrillic or Greek (banned.ts mixesScripts). */
export function wishMixesScripts(wish: Wish): boolean {
  return [wish.text, wish.paid_by ?? "", wish.term ?? ""].some(mixesScripts);
}

export interface Violation {
  field: string;
  message: string;
  /** Banned-word hits are never printed to logs or transcripts. */
  secret?: boolean;
}

export class ArbiterInvalid extends Error {
  readonly violations: Violation[];
  constructor(violations: Violation[]) {
    super(`arbiter output invalid after one re-call: ${violations.map(publicText).join("; ")}`);
    this.name = "ArbiterInvalid";
    this.violations = violations;
  }
}

export function publicText(v: Violation): string {
  return v.secret ? `${v.field}: contains a banned word (masked)` : `${v.field}: ${v.message}`;
}

export interface CallRow {
  model: string;
  requested_model: string;
  stop_reason: string | null;
  attempt: number;
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number | null;
  cache_read_input_tokens: number | null;
}

function blank(v: string | null): string {
  return v === null || v.trim() === "" ? "(blank)" : JSON.stringify(v);
}

/** Trimmed and lower-cased, for comparing the arbiter's words with "forever" or "nearest". */
function norm(s: string): string {
  return s.trim().toLowerCase();
}

/** Case-folded, curly quotes made straight, whitespace collapsed and trimmed. */
function fold(s: string): string {
  return s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}

export function buildUserTurn(req: ArbiterRequest): string {
  const grants = req.standing.length
    // Each grant's words are quoted as the wish's are: they came from earlier wishes (a visitor's, in the room), so a
    // line break or a forged "Ledger:" inside one stays inside its quotes.
    ? req.standing.map((g) => `- ${g.id} | grant: ${JSON.stringify(g.grant)} | price: ${JSON.stringify(g.price)} | term: ${JSON.stringify(g.term)}`).join("\n")
    : "(none)";
  const t = req.totals;
  return [
    `Wish: ${JSON.stringify(req.wish.text)}`,
    `Paid by: ${blank(req.wish.paid_by)}`,
    `Term: ${blank(req.wish.term)}`,
    `Witness mode: ${req.mode}`,
    `Frame: ${req.frameLine}`,
    // With an image, the header says what the grants' text is for, so it is not read as a picture.
    `${req.frame ? "Standing grants (for the ledger, price.taken_from and forks; draw one only where the image shows it)" : "Standing grants"}:\n${grants}`,
    `Ledger: wishes ${t.wishes}, standing charges ${t.standing}, charge-wishes ${t.charge_wishes}, credits ${t.credits}`,
  ].join("\n");
}

/** With a frame, the user turn is the image block (base64), then the text; without one, the text alone. */
export function buildParams(laws: string, userTurn: string, frame?: ArbiterFrame, houseRules: HouseRuleOverrides = {}): ArbiterParams {
  const content =
    frame === undefined
      ? userTurn
      : [
          { type: "image" as const, source: { type: "base64" as const, media_type: frame.media_type, data: frame.data } },
          { type: "text" as const, text: userTurn },
        ];
  return {
    model: ARBITER_MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: ARBITER_JSON_SCHEMA } },
    system: systemBlock(laws, houseRules),
    messages: [{ role: "user", content }],
  };
}

/** Words too common to show where a price came from. */
const STOPWORDS = new Set(
  ("the and for with from that this these those its his her hers our ours your yours their theirs mine " +
    "all any let are was were but not you she they them him into onto over then than there here have has had " +
    "will would shall can may every each ever more most some such own one").split(" "),
);

/** Case-folded words (letters and digits); apostrophes and punctuation split words. */
function words(s: string): string[] {
  return s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== "");
}

/** Words of at least three letters that are not stopwords. */
function contentWords(s: string): string[] {
  return words(s).filter((w) => (w.match(/\p{L}/gu)?.length ?? 0) >= 3 && !STOPWORDS.has(w));
}

/** What price.taken_from may quote: the wish text, its paid_by, its term, and each standing grant's grant text (never its price). */
function wishSources(req: ArbiterRequest): string[] {
  return [req.wish.text, req.wish.paid_by ?? "", req.wish.term ?? ""];
}

function quoteSources(req: ArbiterRequest): string[] {
  return [...wishSources(req), ...req.standing.map((g) => g.grant)];
}

/**
 * The taken_from rule: the quote is one source's words (folded substring) AND holds a content word
 * that is a whole word there. validate() and the re-call's help both use it.
 */
function quotesASource(taken: string, sources: readonly string[]): boolean {
  const quote = fold(taken);
  const quoted = contentWords(quote);
  return sources.some((src) => {
    const s = fold(src);
    if (quote === "" || !s.includes(quote)) return false;
    const whole = new Set(words(s));
    return quoted.some((w) => whole.has(w));
  });
}

/**
 * The re-call's help for a taken_from violation: the content words the wish's own fields offer
 * (by the validator's own rule), the shortest quotes that pass it, and the grant-not-price rule.
 */
export function takenFromHelp(req: ArbiterRequest): string {
  const own = wishSources(req).filter((t) => t.trim() !== "");
  const offered = [...new Set(own.flatMap((t) => contentWords(fold(t))))];
  const never = "A quote from a standing grant must come from its grant text, never its price text.";
  if (offered.length === 0) {
    return "About price.taken_from: the wish's own words (its text, paid by and term) hold no word a quote can use; quote a standing grant's grant text instead, never its price text.";
  }
  // The shortest passing quotes: each offered word alone, then each field whole (end punctuation dropped).
  const candidates = [...offered, ...own.map((t) => t.trim().replace(/[.!?;:,]+$/, ""))];
  const valid = [...new Set(candidates)].filter((q) => quotesASource(q, own));
  const list = (xs: string[]) => xs.map((x) => JSON.stringify(x)).join(", ");
  return `About price.taken_from: from the wish's own words (its text, paid by and term), a quote must hold at least one of these words: ${list(offered)}. The shortest quotes that pass: ${list(valid)}. ${never}`;
}

/** Both video prompts end with this sentence (house rule; checked case-insensitively, trailing whitespace ignored). */
export const PROMPT_ENDING = "No text on screen.";

/** Post-parse checks from the arbiter contract (master plan 1.3). */
export function validate(out: ArbiterOut, req: ArbiterRequest, banned: readonly RegExp[]): Violation[] {
  const v: Violation[] = [];
  if (!quotesASource(out.price.taken_from, quoteSources(req))) {
    v.push({
      field: "price.taken_from",
      message: `"${out.price.taken_from}" is not words from the wish or from a standing grant`,
    });
  }
  const forever = norm(out.fields.term) === "forever";
  if (forever !== (out.debt.kind === "standing")) {
    v.push({
      field: "debt.kind",
      message: `fields.term is ${JSON.stringify(out.fields.term)} but debt.kind is "${out.debt.kind}"; a named term is "once", and only a "forever" term is "standing"`,
    });
  }
  // Sub-plan B2: the billed probe is 3 s, so a price timed at 1 or 2 s leaves it at least a second to
  // show, if the model keeps the timing the prompt asks for (house rules; not guaranteed).
  const at = out.price.at_seconds;
  if (at !== 1 && at !== 2) {
    v.push({ field: "price.at_seconds", message: `${at} is not 1 or 2 (house rule: price.at_seconds is 1 or 2)` });
  }
  const ids = new Set(req.standing.map((g) => g.id));
  if (out.verdict === "fork") {
    if (out.contradicts === null || !ids.has(out.contradicts)) {
      v.push({ field: "contradicts", message: `a fork must name a standing grant id (got ${out.contradicts ?? "null"})` });
    }
  } else if (out.contradicts !== null) {
    v.push({ field: "contradicts", message: `an accrete must have contradicts null (got ${out.contradicts})` });
  }
  for (const [field, text] of [["grant.prompt", out.grant.prompt], ["price.prompt", out.price.prompt]] as const) {
    if (text.length >= MAX_PROMPT_CHARS) {
      v.push({ field, message: `${text.length} characters; must be under ${MAX_PROMPT_CHARS}` });
    }
  }
  for (const [field, text] of [["grant.prompt", out.grant.prompt], ["price.prompt", out.price.prompt]] as const) {
    if (!text.trimEnd().toLowerCase().endsWith(PROMPT_ENDING.toLowerCase())) {
      v.push({ field, message: `must end with the sentence "${PROMPT_ENDING}"` });
    }
  }
  const strings: Array<[string, string]> = [
    ["reading", out.reading],
    ["fields.paid_by", out.fields.paid_by],
    ["fields.term", out.fields.term],
    ["grant.text", out.grant.text],
    ["grant.prompt", out.grant.prompt],
    ["price.text", out.price.text],
    ["price.taken_from", out.price.taken_from],
    ["price.prompt", out.price.prompt],
    ["reasoning", out.reasoning],
  ];
  for (const [field, text] of strings) {
    for (const hit of bannedHits(text, banned)) {
      v.push({ field, message: `uses "${hit}", which may not appear; reword without it`, secret: true });
    }
    // A homoglyph spelling in the answer is a violation as much as one in the wish. The message never echoes the text.
    if (mixesScripts(text)) {
      v.push({ field, message: "a word mixes Latin letters with Cyrillic or Greek ones; write each word in one alphabet" });
    }
  }
  return v;
}

function parseResponse(
  res: ArbiterResponse,
  req: ArbiterRequest,
  banned: readonly RegExp[],
): { out?: ArbiterOut; violations: Violation[] } {
  if (res.stop_reason === "refusal") {
    throw new ArbiterDeclined(res.stop_details?.category ?? null, res.stop_details?.explanation ?? null);
  }
  if (res.stop_reason === "max_tokens") {
    return { violations: [{ field: "response", message: "output was cut off at max_tokens; answer more briefly" }] };
  }
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { violations: [{ field: "response", message: "not valid JSON" }] };
  }
  const parsed = ArbiterOut.safeParse(json);
  if (!parsed.success) {
    return {
      violations: parsed.error.issues.map((i) => ({ field: i.path.join(".") || "response", message: i.message })),
    };
  }
  return { out: parsed.data, violations: validate(parsed.data, req, banned) };
}

/** The re-call quotes each violation, except that a banned word is never repeated back. */
function retryLine(x: Violation): string {
  return x.secret ? `- ${x.field}: contains a word that may not appear; reword that field` : `- ${x.field}: ${x.message}`;
}

function retryTurn(userTurn: string, violations: Violation[], req: ArbiterRequest): string {
  const lines = [...new Set(violations.map(retryLine))];
  // A failed quote gets help: which words it may use, and that a grant's price text is not a source.
  if (violations.some((x) => x.field === "price.taken_from")) lines.push(takenFromHelp(req));
  return `${userTurn}\n\nYour previous answer broke these rules:\n${lines.join("\n")}\nAnswer again, fixing every one.`;
}

export interface CallOptions {
  laws: string;
  /** The compiled banned list (required: the paid path never runs without it). */
  banned: readonly RegExp[];
  onCall?: (row: CallRow) => void;
  /** Every answer that parses, as soon as it parses (before validation decides on a re-call). */
  onAnswer?: (answer: ArbiterOut, attempt: number, violations: Violation[]) => void;
  /** Replacements for house rules 1, 4 and 6; none for P02 and the room. */
  houseRules?: HouseRuleOverrides;
}

/**
 * One wish -> one ArbiterOut. A wish that hits the banned list throws WishBanned before any
 * call. A refusal throws ArbiterDeclined (no retry). A failed validation re-calls once with
 * the violations quoted (banned words masked), then throws ArbiterInvalid.
 */
export async function callArbiter(client: ArbiterClient, raw: ArbiterRequest, opts: CallOptions): Promise<ArbiterOut> {
  // Parsed here too, so no caller (the Worker included) can skip the cleaning or the cap.
  const req: ArbiterRequest = { ...raw, wish: Wish.parse(raw.wish) };
  if (wishIsBanned(req.wish, opts.banned)) throw new WishBanned();
  const userTurn = buildUserTurn(req);
  let turn = userTurn;
  let last: Violation[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    // The re-call shows the same frame: only the text gains the violations.
    const params = buildParams(opts.laws, turn, req.frame, opts.houseRules);
    const res = await client.create(params);
    opts.onCall?.({
      model: res.model,
      requested_model: ARBITER_MODEL,
      stop_reason: res.stop_reason,
      attempt,
      input_tokens: res.usage.input_tokens,
      output_tokens: res.usage.output_tokens,
      cache_creation_input_tokens: res.usage.cache_creation_input_tokens,
      cache_read_input_tokens: res.usage.cache_read_input_tokens,
    });
    const { out, violations } = parseResponse(res, req, opts.banned);
    if (out) opts.onAnswer?.(out, attempt, violations);
    if (out && violations.length === 0) return out;
    last = violations;
    turn = retryTurn(userTurn, violations, req);
  }
  throw new ArbiterInvalid(last);
}
