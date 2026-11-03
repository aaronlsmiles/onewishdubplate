/**
 * The node side of `engine witness` (sub-plan D4b): reading a visitor's row from the room's D1 over the Cloudflare API,
 * deciding whether it may be promoted, marking it promoted, and the local log that lets a run that stopped part-way
 * carry on without asking or spending twice. Node-side only: the Worker never imports it.
 *
 * There is ONE copy of the Cloudflare API client, web/tools/cf-api.ts (the stage tools' own); this file imports it across
 * workspaces rather than copying it. It is given a `Cf` (token, account id, injectable fetch), so tests pass fake-cf's.
 */
import { existsSync, readFileSync } from "node:fs";
import { d1IdByName, d1Query } from "../../web/tools/cf-api.ts";
import type { Cf } from "../../web/tools/cf-api.ts";
import { Wish } from "./schema.ts";
import type { Wish as WishT } from "./schema.ts";

export type Stage = "staging" | "production";
export const STAGES: readonly Stage[] = ["staging", "production"];

/** The room's D1 database for each stage. A web test holds these equal to web/tools/gen-wrangler.ts's D1_NAMES. */
export const D1_NAMES: Record<Stage, string> = { production: "onewishdubplate-room", staging: "onewishdubplate-room-staging" };

/** The canonical branch every promoted wish goes on, found by this name (never by an assumed id), and where it opens. */
export const ROOM_BRANCH = "Room";
export const ROOM_FROM = "n010";

/** A visitor row id (db.ts: printf('v%03d', seq)). */
export const VISITOR_ID = /^v\d{3,9}$/;

/** What is read of a row. Never email_hash: it is not selected, so it cannot reach a log, a world or the screen. */
export interface PromotableRow {
  id: string;
  status: string;
  wished_status: string | null;
  billed_status: string | null;
  promoted_as: string | null;
  wish_json: string;
}

const COLUMNS = "id, status, wished_status, billed_status, promoted_as, wish_json";

export async function fetchRow(cf: Cf, dbId: string, id: string): Promise<PromotableRow | null> {
  const rows = await d1Query<PromotableRow>(cf, dbId, `SELECT ${COLUMNS} FROM visitor_nodes WHERE id = ?1`, [id]);
  return rows[0] ?? null;
}

export const d1IdFor = (cf: Cf, stage: Stage): Promise<string> => d1IdByName(cf, D1_NAMES[stage]);

const terminal = (v: string | null): boolean => v === "succeeded" || v === "failed";

/** A plain sentence for why this row cannot be promoted, or null when it can. */
export function refusalFor(row: PromotableRow | null, id: string, stage: Stage): string | null {
  if (row === null) return `${id} is not in the ${stage} room.`;
  if (row.status === "promoted" || row.promoted_as !== null) {
    return `${id} is already promoted${row.promoted_as === null ? "" : ` (as ${row.promoted_as})`}.`;
  }
  if (row.status !== "done") return `${id} is "${row.status}": only a wish whose drafts have finished ("done") can be promoted.`;
  if (!terminal(row.wished_status) || !terminal(row.billed_status)) {
    return `${id} is "done" but a draft lane has not finished (wished ${row.wished_status ?? "none"}, billed ${row.billed_status ?? "none"}).`;
  }
  return null;
}

/** The row's wish as the engine reads it; a row that does not parse is a plain error, never half a wish. */
export function wishOf(row: PromotableRow): WishT {
  const parsed = Wish.safeParse(JSON.parse(row.wish_json));
  if (!parsed.success) throw new Error(`${row.id}'s stored wish does not parse`);
  return parsed.data;
}

/** The row could not be marked promoted: another run got there first, or it is no longer "done". */
export class MarkRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MarkRefused";
  }
}

/** The guarded UPDATE: only a "done" row that is not already promoted moves, and it records the canonical node. */
export const MARK_SQL =
  "UPDATE visitor_nodes SET status = 'promoted', promoted_as = ?1 WHERE id = ?2 AND status = 'done' AND promoted_as IS NULL RETURNING id";

/** Marks the row promoted as `node`. Throws MarkRefused if the guard matched nothing; a CfError for an API failure. */
export async function markPromoted(cf: Cf, dbId: string, id: string, node: string): Promise<void> {
  if (!/^n\d+$/.test(node)) throw new Error(`"${node}" is not a canonical node id`);
  const rows = await d1Query(cf, dbId, MARK_SQL, [node, id]);
  if (rows.length !== 1) throw new MarkRefused(`${id} was not "done" and unpromoted when the mark ran; nothing was changed`);
}

// ---- Takedown (engine room hide) --------------------------------------------------------------------------------

/** The statuses a takedown moves a row from: web/src/lib/room/db.ts MOVES_INTO.hidden (a web test holds them equal). */
export const HIDE_FROM: readonly string[] = ["done", "promoted", "rendering"];

/** The guarded UPDATE: only a row in HIDE_FROM moves to hidden, and it hands back what the takedown needs next. */
export const HIDE_SQL =
  `UPDATE visitor_nodes SET status = 'hidden' WHERE id = ?1 AND status IN (${HIDE_FROM.map((s) => `'${s}'`).join(", ")}) ` +
  "RETURNING id, promoted_as, wished_clip_key, billed_clip_key";

/** What a hidden row hands back. Never email_hash. */
export interface HiddenRow {
  id: string;
  promoted_as: string | null;
  wished_clip_key: string | null;
  billed_clip_key: string | null;
}

/** Moves the row to hidden. Null when the guard matched nothing (missing, or not in HIDE_FROM); a CfError on failure. */
export async function hideRow(cf: Cf, dbId: string, id: string): Promise<HiddenRow | null> {
  const rows = await d1Query<HiddenRow>(cf, dbId, HIDE_SQL, [id]);
  return rows[0] ?? null;
}

/** A row's status alone, for saying why a takedown did nothing; null when there is no such row. */
export async function statusOf(cf: Cf, dbId: string, id: string): Promise<string | null> {
  const rows = await d1Query<{ status: string }>(cf, dbId, "SELECT status FROM visitor_nodes WHERE id = ?1", [id]);
  return rows[0]?.status ?? null;
}

// ---- The witness log (runs/witness.jsonl) ------------------------------------------------------------------------

export const WITNESS_LOG = "runs/witness.jsonl";

export interface Pending {
  node: string;
  branch: string;
}

/**
 * The node a row was already witnessed into this world as, if the log says it was not marked afterwards. A run that
 * stopped after the arbiter's answer (a render that failed, a mark the API refused) is carried on from here, so the
 * second run never asks the arbiter again or makes a second node. Each row names its stage: staging's v003 is not
 * production's. A log line that does not parse stops the run (null cannot be told from "never witnessed").
 */
export function pendingFor(logPath: string, stage: Stage, id: string): Pending | null {
  if (!existsSync(logPath)) return null;
  let pending: Pending | null = null;
  for (const [i, line] of readFileSync(logPath, "utf8").split("\n").entries()) {
    if (line.trim() === "") continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch {
      throw new Error(`${logPath} line ${i + 1} is not valid JSON, so it cannot be told whether ${id} was already witnessed`);
    }
    if (row.stage !== stage || row.row !== id) continue;
    if (row.event === "witnessed" && typeof row.node === "string" && typeof row.branch === "string") pending = { node: row.node, branch: row.branch };
    else if (row.event === "marked") pending = null;
  }
  return pending;
}
