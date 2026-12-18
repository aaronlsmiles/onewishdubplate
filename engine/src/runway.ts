/**
 * The Runway client's pure half (no node:*, no process): safe for the Worker. Prices, the spend
 * guard, the spend-log arithmetic and the request body. The CLI's paid call, with its log rows,
 * the wait and the download, is in runway-node.ts.
 *
 * Ported from the studio client (tools/runway/runway_gen.py): COST L51, estimate_simple L156,
 * require_yes L858, exit codes L41.
 */

/** Credits per unit, copied from the studio client's COST table ($0.01 a credit). Only the models this project calls. */
export const COST = {
  gen4_turbo: ["video_per_s", 5],
  "gen4.5": ["video_per_s", 12],
} as const;
export type VideoModel = keyof typeof COST;

/** Credits for an image-to-video call, or null if the model is not in COST (estimate_simple). */
export function estimate(model: string, seconds?: number): number | null {
  return Object.hasOwn(COST, model) ? videoCredits(model as VideoModel, seconds ?? 5) : null;
}

/** The estimate for a model the table has: never null, so no caller can carry an unknown cost past the guard. */
export function videoCredits(model: VideoModel, seconds: number): number {
  return COST[model][1] * seconds;
}

/** Exit codes, as the studio client's: 1 failed, 3 refused, 4 still running. */
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 3;
export const EXIT_PENDING = 4;

/** The spend log P02 counts, and the name its messages use. */
const P02_LOG = "runs/runway-calls.jsonl";

/** The engine's backstop over everything logged in runs/runway-calls.jsonl (criteria: £55). */
export const HARD_STOP_CREDITS = 7000;
/** --max-credits when none is given, on every paid command. */
export const DEFAULT_MAX_CREDITS = 400;

/** The spend guard said no. The CLI exits 3. */
export class SpendRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpendRefused";
  }
}

export interface SpendGate {
  yes: boolean;
  maxCredits: number | null;
  /** Credits already logged (spentCredits). With hardStop, refuses past the backstop. */
  spent?: number;
  hardStop?: number;
  /** The log the spent figure comes from, as the refusal names it; P02's by default. */
  log?: string;
}

/** Python's "{:g}" for the numbers we print: 400 -> "400", 12.5 -> "12.5". */
function g(n: number): string {
  return String(Number(n.toPrecision(6)));
}

/**
 * The spend guard (require_yes): show the estimate; refuse unless --yes was given, the estimate is
 * known and under --max-credits, and it stays inside the hard stop. Messages are the studio's;
 * the hard-stop line is new. Every line goes to `err` (the studio prints to stderr).
 */
export function requireYes(gate: SpendGate, est: number | null, what: string, err: (line: string) => void): void {
  const shown =
    est !== null ? `~${est} credits (≈ $${(est * 0.01).toFixed(2)})` : "unknown cost (model not in COST; check the dashboard)";
  err(`${what}: estimate ${shown}`);
  const refuse = (line: string): never => {
    err(line);
    throw new SpendRefused(line);
  };
  if (gate.maxCredits !== null && est === null) {
    refuse(`Refusing: --max-credits ${g(gate.maxCredits)} is set but the cost is unknown, so the ceiling cannot be checked.`);
  }
  if (gate.maxCredits !== null && est !== null && est > gate.maxCredits) {
    refuse(`Refusing: the estimate is over --max-credits ${g(gate.maxCredits)}.`);
  }
  if (gate.hardStop !== undefined) {
    const spent = gate.spent ?? 0;
    if (est === null || spent + est > gate.hardStop) {
      refuse(
        `Refusing: ${g(spent)} credits are already logged in ${gate.log ?? P02_LOG}; this estimate would take the total to ${est === null ? "an unknown figure" : g(spent + est)}, past the hard stop of ${g(gate.hardStop)}.`,
      );
    }
  }
  if (!gate.yes) {
    refuse("Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.");
  }
}

/** A spend-log line that cannot be read. The CLI refuses (exit 3): it cannot count what was spent. */
export class SpendLogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpendLogError";
  }
}

export type SpendRow = Record<string, unknown>;

/** One row per non-blank line. A line that is not a JSON object throws SpendLogError naming the line. */
export function parseSpendLog(text: string, log: string = P02_LOG): SpendRow[] {
  const rows: SpendRow[] = [];
  text.split("\n").forEach((line, i) => {
    if (line.trim() === "") return;
    let v: unknown;
    try {
      v = JSON.parse(line);
    } catch {
      throw new SpendLogError(`${log} line ${i + 1} is not valid JSON.`);
    }
    if (v === null || typeof v !== "object" || Array.isArray(v)) {
      throw new SpendLogError(`${log} line ${i + 1} is not a JSON object.`);
    }
    rows.push(v as SpendRow);
  });
  return rows;
}

export interface Spent {
  /** Credits counted against the hard stop. */
  credits: number;
  /** Calls with a pre row. */
  calls: number;
  /** Of `credits`, the part held for calls with no final cost (their estimate). */
  reserved: number;
}

/**
 * The HTTP statuses on a submit that mean Runway refused the request before making a task: bad
 * request, auth, not found, too large, unprocessable, rate-limited. Only these count 0. Any other
 * 4xx (408, 409, ...) may have come after the task was made, so it holds the estimate like a 5xx.
 */
export const REFUSED_SUBMIT_STATUSES: readonly number[] = [400, 401, 403, 404, 413, 422, 429];

/** True when a submit_error with this status means no task exists (see REFUSED_SUBMIT_STATUSES). */
export function submitRefused(status: unknown): boolean {
  return typeof status === "number" && REFUSED_SUBMIT_STATUSES.includes(status);
}

const MONEY_FIELDS = ["our_estimate", "estimated_cost_credits", "cost_credits"] as const;

/**
 * What the log says was spent, call by call (rows joined on call_id):
 * - a `final` row with a numeric cost_credits counts that cost;
 * - a `submit_error` whose status is in REFUSED_SUBMIT_STATUSES counts 0 (Runway refused it; no task exists);
 * - anything else with a `pre` row (no final, a final with no cost, another 4xx, a 5xx or network
 *   submit error, a timeout, a poll error) holds max(our_estimate, the created row's
 *   estimated_cost_credits), because the task may exist and be billed.
 * Rows without a matching pre row (`engine fetch`) are ignored. SpendLogError (the CLI
 * refuses, exit 3) for: a pre row without a string call_id or a numeric our_estimate; a negative
 * our_estimate, estimated_cost_credits or cost_credits on any row; a call with both a created row
 * and a submit_error (the engine never writes both, so the log cannot be trusted to count it).
 */
export function spentCredits(rows: readonly SpendRow[], log: string = P02_LOG): Spent {
  const est = new Map<string, number>();
  const cap = new Map<string, number>();
  const cost = new Map<string, number>();
  const created = new Set<string>();
  const submitErrors = new Map<string, unknown>();
  rows.forEach((r, i) => {
    const where = `${log} row ${i + 1}`;
    for (const f of MONEY_FIELDS) {
      const v = r[f];
      if (typeof v === "number" && !(v >= 0)) throw new SpendLogError(`${where}: ${f} is negative (${v}).`);
    }
    if (r.event === "pre" && typeof r.call_id !== "string") {
      throw new SpendLogError(`${where}: a pre row has no string call_id.`);
    }
    const id = typeof r.call_id === "string" ? r.call_id : null;
    if (id === null) return;
    if (r.event === "pre") {
      if (typeof r.our_estimate !== "number") {
        throw new SpendLogError(`${where}: a pre row has no numeric our_estimate.`);
      }
      est.set(id, r.our_estimate);
    } else if (r.event === "created") {
      created.add(id);
      if (typeof r.estimated_cost_credits === "number") cap.set(id, r.estimated_cost_credits);
    } else if (r.event === "final" && typeof r.cost_credits === "number") {
      cost.set(id, r.cost_credits);
    } else if (r.event === "submit_error") {
      submitErrors.set(id, r.status);
    }
  });
  for (const id of submitErrors.keys()) {
    if (created.has(id)) {
      throw new SpendLogError(`${log}: call ${id} has both a created row and a submit_error; it cannot be counted.`);
    }
  }
  let credits = 0;
  let reserved = 0;
  for (const [id, e] of est) {
    const c = cost.get(id);
    if (c !== undefined) credits += c;
    else if (!submitRefused(submitErrors.get(id))) {
      const held = Math.max(e, cap.get(id) ?? 0);
      credits += held;
      reserved += held;
    }
  }
  return { credits, calls: est.size, reserved };
}

/**
 * The API the engine calls: the base URL and X-Runway-Version that @runwayml/sdk (pinned in
 * package.json) sends by default. The Worker calls the same API with fetch, so it names them here;
 * test/runway.test.ts checks they still equal the SDK's.
 */
export const RUNWAY_API_BASE = "https://api.dev.runwayml.com";
export const RUNWAY_API_VERSION = "2024-11-06";

/** The one ratio the world renders at (Gen-4.5 output 1280×720, 24 fps). */
export const RATIO = "1280:720";
/** Runway's limit on promptText, in UTF-16 code units (api.md, image_to_video). */
export const PROMPT_TEXT_MAX = 1000;
/** Runway's limit on a promptImage data URI (SDK type docs: "up to 5MB"); read as 5,000,000 characters to be safe. */
export const DATA_URI_MAX = 5_000_000;

export interface ImageToVideoInput {
  model: VideoModel;
  /** A data URI, an https URL or a runway:// URI. */
  promptImage: string;
  promptText: string;
  duration: number;
  seed: number;
}

export interface ImageToVideoBody extends ImageToVideoInput {
  ratio: typeof RATIO;
}

/** A request the API would reject, caught before any call. */
export class RequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RequestError";
  }
}

/** The /v1/image_to_video body, checked against the limits in api.md (duration 2–10, seed 0–4294967295, prompt 1–1000). */
export function imageToVideoBody(input: ImageToVideoInput): ImageToVideoBody {
  if (!Number.isInteger(input.duration) || input.duration < 2 || input.duration > 10) {
    throw new RequestError(`duration must be a whole number of seconds from 2 to 10, not ${input.duration}`);
  }
  if (!Number.isInteger(input.seed) || input.seed < 0 || input.seed > 4294967295) {
    throw new RequestError(`seed must be an integer from 0 to 4294967295, not ${input.seed}`);
  }
  if (input.promptText.trim() === "" || input.promptText.length > PROMPT_TEXT_MAX) {
    throw new RequestError(`promptText must be 1 to ${PROMPT_TEXT_MAX} characters, not ${input.promptText.length}`);
  }
  if (input.promptImage.length > DATA_URI_MAX) {
    throw new RequestError(`promptImage is ${input.promptImage.length} characters; Runway takes up to ${DATA_URI_MAX}`);
  }
  return {
    model: input.model,
    promptImage: input.promptImage,
    promptText: input.promptText,
    ratio: RATIO,
    duration: input.duration,
    seed: input.seed,
  };
}

/** The slice of @runwayml/sdk the engine uses. `new RunwayML()` satisfies it; tests pass a fake. */
export interface CreatedTask {
  id: string;
  estimatedCost?: { credits: number };
}

export interface SucceededTask {
  id: string;
  status: "SUCCEEDED";
  output: string[];
  cost?: { credits: number };
}

export interface WaitOptions {
  timeout?: number | null;
}

/** What `imageToVideo.create()` returns: a promise of the created task, with the SDK's wait helper on it. */
export type PendingTask = PromiseLike<CreatedTask> & {
  waitForTaskOutput(options?: WaitOptions): Promise<SucceededTask>;
};

/** What `tasks.retrieve()` says about a task, in the fields the engine reads (every status shares `id` and `status`). */
export interface TaskState {
  id: string;
  status: string;
  cost?: { credits: number };
  output?: string[];
  failure?: string;
  failureCode?: string;
}

export interface RunwayClient {
  imageToVideo: {
    create(body: ImageToVideoBody, options?: { maxRetries?: number }): PendingTask;
  };
  tasks: {
    retrieve(id: string): PromiseLike<TaskState>;
  };
}

/**
 * The Worker path (sub-plan D): create the task and return its id; never wait (a Worker cannot
 * wait minutes; the browser polls and the Worker retrieves). maxRetries 0: the SDK sends no
 * idempotency key, so a retried POST could create and bill a second task.
 */
export async function createTask(client: RunwayClient, body: ImageToVideoBody): Promise<CreatedTask> {
  return await client.imageToVideo.create(body, { maxRetries: 0 });
}
