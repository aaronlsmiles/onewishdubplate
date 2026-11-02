/**
 * The CLI's paid call (node side): the three spend-log rows, the SDK's wait helper, the download.
 * A port of paid_call() in tools/runway/runway_gen.py (L736-L790): pre, created and final rows with
 * the studio's field names, each prefixed with a UTC time and fsynced; failures are logged and never
 * resubmitted; a timeout never cancels.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync, fsyncSync, closeSync } from "node:fs";
import { dirname, resolve } from "node:path";
import RunwayML, { APIConnectionError, APIError, TaskFailedError, TaskTimedOutError } from "@runwayml/sdk";
import type { ClientOptions } from "@runwayml/sdk";
import { appendJsonl } from "./log.ts";
import { DATA_URI_MAX, EXIT_FAILED, EXIT_PENDING, RequestError, parseSpendLog, spentCredits, submitRefused } from "./runway.ts";
import type { ImageToVideoBody, RunwayClient, Spent, SpendRow, SucceededTask } from "./runway.ts";

/** Where every paid Runway call is logged, relative to the repo root (committed, as P47 chose). */
export const SPEND_LOG = "runs/runway-calls.jsonl";
export const ENDPOINT = "/image_to_video";
/** How long the CLI waits for a video task: the studio's VIDEO_TIMEOUT (L37), 30 minutes. A timeout never cancels. */
export const VIDEO_TIMEOUT_MS = 30 * 60 * 1000;

/**
 * The real client. The SDK reads RUNWAYML_API_SECRET; the poll GETs keep the SDK's default retries.
 * `options` is for tests only (an apiKey of "test" and a mocked fetch); the CLI passes none.
 */
export function runwaySdk(options?: ClientOptions): RunwayClient {
  return new RunwayML(options);
}

/** SHA-256 of the canonical JSON (sorted keys, no spaces, non-ASCII kept): the studio's sha256_json. */
export function sha256Json(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return createHash("sha256").update(JSON.stringify(sort(value)), "utf8").digest("hex");
}

export function fileSha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** A local PNG as a data URI for promptImage. Refuses past Runway's size limit before any call. */
export function pngDataUri(path: string): string {
  const uri = `data:image/png;base64,${readFileSync(path).toString("base64")}`;
  if (uri.length > DATA_URI_MAX) {
    throw new RequestError(`${path} is too big to send inline (${uri.length} characters; the limit is ${DATA_URI_MAX})`);
  }
  return uri;
}

/** Append one spend-log row: UTC `time` first, then the row, fsynced (log_row). */
export function logRow(path: string, row: Record<string, unknown>): void {
  appendJsonl(path, row);
}

/**
 * The spend log read once: its rows (none if it does not exist yet) and what they spent. Throws
 * SpendLogError when a line cannot be read or counted.
 */
export function readSpend(path: string): { rows: SpendRow[]; spent: Spent } {
  const rows = existsSync(path) ? parseSpendLog(readFileSync(path, "utf8")) : [];
  return { rows, spent: spentCredits(rows) };
}

/** Fetch an output URL to `dest` (written as dest.part, fsynced, then renamed). No credentials go to the CDN. */
export async function downloadTo(url: string, dest: string): Promise<void> {
  mkdirSync(dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0) throw new Error("empty body");
    const fd = openSync(part, "w");
    try {
      writeSync(fd, bytes);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(part, dest);
  } finally {
    rmSync(part, { force: true });
  }
}

/** The call stopped. `code` is the exit code: 1 failed (logged, never resubmitted), 4 still running. */
export class CallStopped extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = "CallStopped";
    this.code = code;
  }
}

export interface PaidCallDeps {
  runway: RunwayClient;
  /** Absolute path of the spend log. */
  log: string;
  /** Absolute repo root; `out` paths are relative to it. */
  cwd: string;
  err: (line: string) => void;
  download: (url: string, dest: string) => Promise<void>;
  /** Milliseconds now, for waited_seconds (Date.now when absent). */
  clock?: () => number;
}

export interface PaidCall {
  label: string;
  body: ImageToVideoBody;
  est: number;
  /** sha256 of the input image file (input_sha256). */
  inputSha: string;
  /** Where the clip is saved, relative to the repo root. */
  out: string;
  meta: Record<string, unknown>;
}

export interface PaidResult {
  call_id: string;
  task_id: string;
  cost_credits: number | null;
  path: string;
}

function fetchHint(tid: string, out: string): string {
  return `fetch it later (outputs live 24-48 h): tools/runway/runway.sh fetch --task ${tid} --out ${out} --log ${SPEND_LOG}`;
}

function short(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

/**
 * Submit one image-to-video task, wait for it with the SDK helper chained on the unawaited
 * create(), download the output at once, and log pre / created / final. Never resubmits.
 */
export async function paidImageToVideo(deps: PaidCallDeps, call: PaidCall): Promise<PaidResult> {
  const callId = randomUUID().replace(/-/g, "").slice(0, 12);
  const clock = deps.clock ?? Date.now;
  deps.err(`→ submit ${call.label} (${ENDPOINT}); our estimate: ${call.est} credits`);
  logRow(deps.log, {
    event: "pre",
    call_id: callId,
    label: call.label,
    model: call.body.model,
    endpoint: ENDPOINT,
    input_seconds: null,
    request_sha256: sha256Json(call.body),
    input_sha256: call.inputSha,
    our_estimate: call.est,
    seed: call.body.seed,
    meta: call.meta,
    out: call.out,
  });
  // No retries on the POST: the SDK sends no idempotency key, so a retry could create a second task.
  const pending = deps.runway.imageToVideo.create(call.body, { maxRetries: 0 });
  const sentAt = clock();
  const done = pending.waitForTaskOutput({ timeout: VIDEO_TIMEOUT_MS });
  done.catch(() => {}); // a failed submit rejects this too; it is handled once, below
  let tid: string;
  let cap: number | null;
  try {
    const created = await pending;
    tid = created.id;
    cap = created.estimatedCost?.credits ?? null;
  } catch (e) {
    const status = e instanceof APIError && typeof e.status === "number" ? e.status : 0;
    logRow(deps.log, { event: "submit_error", call_id: callId, status, error: short(e) });
    // Only the refused statuses prove no task exists; anything else may have made (and billed) one.
    if (!submitRefused(status) || e instanceof APIConnectionError) {
      deps.err("The request may have reached Runway: check the dashboard before sending it again.");
    }
    throw new CallStopped(`submit failed (${status === 0 ? "no HTTP status" : `HTTP ${status}`}): ${short(e)}`, EXIT_FAILED);
  }
  logRow(deps.log, { event: "created", call_id: callId, task_id: tid, estimated_cost_credits: cap });
  if (cap !== null && cap > call.est * 1.5) {
    deps.err(
      `note: the API's estimatedCost is ${cap} credits, well above our ${call.est}. It is a cap; the final cost.credits is what counts.`,
    );
  }
  let task: SucceededTask;
  try {
    task = await done;
  } catch (e) {
    if (e instanceof TaskFailedError) {
      const d = e.taskDetails as { status: string; cost?: { credits: number }; failure?: string; failureCode?: string };
      logRow(deps.log, {
        event: "final",
        call_id: callId,
        task_id: tid,
        status: d.status,
        cost_credits: d.cost?.credits ?? null,
        failure: d.failure ?? null,
        failure_code: d.failureCode ?? null,
        output_path: null,
        output_paths: [],
      });
      deps.err(
        `task ${tid} ${d.status}: ${d.failure ?? "no reason given"} [${d.failureCode ?? "no code"}]. Moderation failures are billed; credits are not refunded for SAFETY.INPUT.* failures. Not resubmitted.`,
      );
      throw new CallStopped(`task ${tid} ${d.status}`, EXIT_FAILED);
    }
    if (e instanceof TaskTimedOutError) {
      const waited = Math.round(clock() - sentAt) / 1000;
      logRow(deps.log, { event: "timeout", call_id: callId, task_id: tid, waited_seconds: waited });
      deps.err(`task ${tid} still running after ${waited}s; NOT cancelled. ${fetchHint(tid, call.out)}`);
      throw new CallStopped(`task ${tid} still running`, EXIT_PENDING);
    }
    const status = e instanceof APIError && typeof e.status === "number" ? e.status : null;
    logRow(deps.log, { event: "poll_error", call_id: callId, task_id: tid, status, error: short(e) });
    deps.err(`polling task ${tid} failed (${short(e).slice(0, 200)}); the task is NOT cancelled and may still be running. ${fetchHint(tid, call.out)}`);
    throw new CallStopped(`polling task ${tid} failed`, EXIT_PENDING);
  }
  const row: Record<string, unknown> = {
    event: "final",
    call_id: callId,
    task_id: tid,
    status: task.status,
    cost_credits: task.cost?.credits ?? null,
    failure: null,
    failure_code: null,
    output_path: null,
    output_paths: [],
  };
  const url = task.output[0];
  let failure: string | null = url === undefined ? "no output URL" : null;
  if (url !== undefined) {
    try {
      await deps.download(url, resolve(deps.cwd, call.out));
      row.output_path = call.out;
      row.output_paths = [call.out];
    } catch (e) {
      failure = short(e).slice(0, 300);
    }
  }
  if (failure !== null) {
    // The task is paid for: keep the row and the id, then stop loudly.
    row.download_error = failure;
    logRow(deps.log, row);
    deps.err(`task ${tid} succeeded but the download failed (${failure}); ${fetchHint(tid, call.out)}`);
    throw new CallStopped(`download failed for task ${tid}`, EXIT_FAILED);
  }
  logRow(deps.log, row);
  return { call_id: callId, task_id: tid, cost_credits: task.cost?.credits ?? null, path: call.out };
}
