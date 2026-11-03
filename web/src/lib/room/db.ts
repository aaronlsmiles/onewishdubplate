// The room's records: quotas and the visitor rows (migrations/0001_room.sql). Everything here is built for D1, which
// is SQLite behind one writer: a single statement is atomic, and batch() runs its statements as one transaction, in
// order, rolling all of them back if one throws. There is no interactive BEGIN, so nothing here reads a value, decides
// in JavaScript and writes it back; each decision is inside the statement that acts on it.
//
// Two counters that must move together (a visitor's day and the room's day; the room's day and the month) are moved by
// a batch of two conditional statements. The first holds both caps in its WHERE and writes a one-off token on its row.
// The second applies only if that row still carries the token, which it can only if the first applied: nothing runs
// between the two statements of a batch. A refusal therefore leaves both counters as they were, and no statement ever
// throws to say no.
import type { D1Like, D1Result } from './d1';
import type { RoomEnv } from './gate';

// ---- Clock, caps, binding -------------------------------------------------------------------------------------

/** The UTC day and month of a time, as the quota rows key them. The caller passes its clock's now, so tests can set it. */
export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const utcMonth = (ms: number): string => new Date(ms).toISOString().slice(0, 7);

export interface Caps { readingsVisitor: number; readingsAll: number; creditsDay: number; creditsMonth: number; callsDay: number }
/** Aaron's caps (call 73): 2 readings a visitor a day, 10 in all; 500 credits a day, 2,000 a month. The review round
 *  adds 20 arbiter calls a day in all, never refunded (security M3). */
export const DEFAULT_CAPS: Readonly<Caps> = { readingsVisitor: 2, readingsAll: 10, creditsDay: 500, creditsMonth: 2000, callsDay: 20 };

/** The Worker vars that set each cap (gen-wrangler writes them, capsFromEnv reads them). */
export const CAP_VARS: Readonly<Record<keyof Caps, string>> = {
  readingsVisitor: 'OWD_CAP_READINGS_VISITOR',
  readingsAll: 'OWD_CAP_READINGS_ALL',
  creditsDay: 'OWD_CAP_CREDITS_DAY',
  creditsMonth: 'OWD_CAP_CREDITS_MONTH',
  callsDay: 'OWD_CAP_CALLS_DAY',
};

/** A var that is absent is the default. One that is present but not a whole number of 0 or more closes that cap to 0:
 *  a typo should stop spending, not raise the ceiling. Numbers and digit strings are both read (vars are strings). */
function cap(v: unknown, dflt: number): number {
  if (v === undefined || v === null) return dflt;
  const n = typeof v === 'string' ? (/^\d{1,9}$/.test(v.trim()) ? Number(v.trim()) : NaN) : v;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
export function capsFromEnv(env: RoomEnv): Caps {
  return {
    readingsVisitor: cap(env[CAP_VARS.readingsVisitor], DEFAULT_CAPS.readingsVisitor),
    readingsAll: cap(env[CAP_VARS.readingsAll], DEFAULT_CAPS.readingsAll),
    creditsDay: cap(env[CAP_VARS.creditsDay], DEFAULT_CAPS.creditsDay),
    creditsMonth: cap(env[CAP_VARS.creditsMonth], DEFAULT_CAPS.creditsMonth),
    callsDay: cap(env[CAP_VARS.callsDay], DEFAULT_CAPS.callsDay),
  };
}

/** The D1 binding from the Worker's env, or a throw that names the binding and nothing else. */
export function dbFrom(env: RoomEnv): D1Like {
  const db = env.DB;
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') throw new Error('the DB binding is missing');
  return db;
}

// ---- Shapes ---------------------------------------------------------------------------------------------------

export const STATUSES = ['read', 'taken', 'left', 'rendering', 'done', 'failed', 'promoted', 'hidden'] as const;
export type Status = (typeof STATUSES)[number];
/** The rows that stand in the room's world: taken, and not since failed, left or hidden. D3 replays these in seq order.
 *  A hidden row (Aaron's takedown, migrations/0004) is out of the world, /api/room and the page. */
export const LANE_STATUSES: readonly Status[] = ['taken', 'rendering', 'done', 'promoted'];
export type Lane = 'wished' | 'billed';
export const LANES: readonly Lane[] = ['wished', 'billed'];

/** A lane's draft, as <lane>_status holds it (D3). Null until the take's create answers. `pending` and `running` follow
 *  Runway's task; `succeeded` means the clip is in R2; `failed` means no clip will come (a create that made no task, or a
 *  task that failed). The last two are terminal: nothing resubmits a lane. */
export const LANE_STATES = ['pending', 'running', 'succeeded', 'failed'] as const;
export type LaneState = (typeof LANE_STATES)[number];
export const isLaneState = (v: unknown): v is LaneState => (LANE_STATES as readonly unknown[]).includes(v);
export const laneTerminal = (v: unknown): boolean => v === 'succeeded' || v === 'failed';

/** A row of visitor_nodes, as the database holds it (snake_case, JSON as text). */
export interface VisitorRow {
  id: string;
  seq: number;
  email_hash: string;
  created_ms: number;
  reading_day: string;
  status: Status;
  lane_head_seq: number;
  wish_json: string;
  arbiter_json: string;
  witnessed_at: string | null;
  branch: string | null;
  wished_task_id: string | null;
  wished_status: LaneState | null;
  wished_clip_key: string | null;
  wished_credits: number;
  wished_refunded_ms: number | null;
  billed_task_id: string | null;
  billed_status: LaneState | null;
  billed_clip_key: string | null;
  billed_credits: number;
  billed_refunded_ms: number | null;
  credits_day: string | null;
  credits_month: string | null;
  reading_refunded_ms: number | null;
  refund_token: string | null;
  claude_in: number;
  claude_out: number;
  last_polled_ms: number;
  /** The canonical node a promoted wish became (migrations/0002); null until engine witness writes it. */
  promoted_as: string | null;
}

const rows = <T>(r: D1Result<T> | undefined): T[] => r?.results ?? [];
const token = (): string => crypto.randomUUID();
const HASH = /^[0-9a-f]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
function need(ok: boolean, what: string): void {
  if (!ok) throw new RangeError(`bad ${what}`);
}

// ---- Readings quota -------------------------------------------------------------------------------------------

export type ReadingReserve = { ok: true } | { ok: false; reason: 'visitor' | 'all' | 'calls' };

/** Spends one reading for this visitor today, or refuses and changes nothing. Refuses when the visitor is at their cap,
 *  the room is at its own, or the room has made its day's arbiter calls. The first statement is the gate (every cap in
 *  its WHERE, the room's row carries the token, and its calls go up by one, never to come down); the second raises the
 *  visitor's row only if the gate passed. */
export async function reserveReading(db: D1Like, caps: Caps, emailHash: string, day: string): Promise<ReadingReserve> {
  need(HASH.test(emailHash) && DAY.test(day), 'reading reservation');
  const t = token();
  const visitorSoFar = '(SELECT readings FROM quota_day WHERE email_hash = ?5 AND day = ?1)';
  const [gate] = await db.batch([
    db
      .prepare(
        'INSERT INTO quota_global (day, readings, credits, calls, last_token) SELECT ?1, 1, 0, 1, ?2 ' +
          `WHERE ?3 > 0 AND ?4 > 0 AND ?6 > 0 AND COALESCE(${visitorSoFar}, 0) < ?4 ` +
          'ON CONFLICT (day) DO UPDATE SET readings = readings + 1, calls = calls + 1, last_token = ?2 ' +
          `WHERE readings < ?3 AND calls < ?6 AND COALESCE(${visitorSoFar}, 0) < ?4 ` +
          'RETURNING readings',
      )
      .bind(day, t, caps.readingsAll, caps.readingsVisitor, emailHash, caps.callsDay),
    db
      .prepare(
        'INSERT INTO quota_day (email_hash, day, readings) SELECT ?1, ?2, 1 WHERE (SELECT last_token FROM quota_global WHERE day = ?2) = ?3 ' +
          'ON CONFLICT (email_hash, day) DO UPDATE SET readings = readings + 1 RETURNING readings',
      )
      .bind(emailHash, day, t),
  ]);
  if (rows(gate).length) return { ok: true };
  // Refused, nothing changed. Say which cap, for the visitor's message: theirs first.
  const u = await usage(db, emailHash, day, day.slice(0, 7));
  return { ok: false, reason: u.visitorReadings >= caps.readingsVisitor ? 'visitor' : u.allReadings >= caps.readingsAll ? 'all' : 'calls' };
}

/** Gives back one reading that never produced a row (the arbiter could not answer). A counter stops at 0. Not
 *  idempotent: the caller refunds a reservation once. A stored row uses refundReadingRow instead. The day's calls are
 *  never given back. */
export async function refundReading(db: D1Like, emailHash: string, day: string): Promise<void> {
  need(HASH.test(emailHash) && DAY.test(day), 'reading refund');
  await db.batch([
    db.prepare('UPDATE quota_day SET readings = MAX(0, readings - 1) WHERE email_hash = ?1 AND day = ?2').bind(emailHash, day),
    db.prepare('UPDATE quota_global SET readings = MAX(0, readings - 1) WHERE day = ?1').bind(day),
  ]);
}

/** Gives back the reading a stored row spent, once: the row records it, and a second call changes nothing. Returns
 *  whether this call gave it back. */
export async function refundReadingRow(db: D1Like, id: string, now: number): Promise<boolean> {
  const t = token();
  const mine = '(SELECT %c FROM visitor_nodes WHERE id = ?1 AND refund_token = ?2)';
  const [guard] = await db.batch([
    db
      .prepare('UPDATE visitor_nodes SET reading_refunded_ms = ?3, refund_token = ?2 WHERE id = ?1 AND reading_refunded_ms IS NULL RETURNING id')
      .bind(id, t, now),
    db
      .prepare(`UPDATE quota_day SET readings = MAX(0, readings - 1) WHERE email_hash = ${mine.replace('%c', 'email_hash')} AND day = ${mine.replace('%c', 'reading_day')}`)
      .bind(id, t),
    db.prepare(`UPDATE quota_global SET readings = MAX(0, readings - 1) WHERE day = ${mine.replace('%c', 'reading_day')}`).bind(id, t),
  ]);
  return rows(guard).length === 1;
}

// ---- Credits quota --------------------------------------------------------------------------------------------

export type CreditsReserve = { ok: true } | { ok: false; reason: 'day' | 'month' | 'row' };
/** Ties a reservation to the row it pays for, so the row records the day, the month and each lane's share in the same
 *  batch (a crash between the two would leak credits). Needs the row to be `taken` and not yet paid for. */
export interface PaysFor { id: string; wished: number; billed: number }

/** Spends `amount` credits against today and this month, or refuses and changes nothing: past the day's cap, past the
 *  month's, or (with `row`) a row that is not a `taken` row awaiting credits. The first statement holds both caps; the
 *  second raises the room's day if the first passed; the third, if asked, writes the shares onto the row. */
export async function reserveCredits(db: D1Like, caps: Caps, day: string, month: string, amount: number, row?: PaysFor): Promise<CreditsReserve> {
  need(DAY.test(day) && MONTH.test(month) && day.startsWith(month), 'credits reservation');
  need(Number.isSafeInteger(amount) && amount > 0, 'credits amount');
  if (row) need(Number.isSafeInteger(row.wished) && Number.isSafeInteger(row.billed) && row.wished >= 0 && row.billed >= 0 && row.wished + row.billed === amount, 'lane shares');
  const t = token();
  const dayCredits = '(SELECT credits FROM quota_global WHERE day = ?6)';
  const rowOk = "(?7 IS NULL OR EXISTS (SELECT 1 FROM visitor_nodes WHERE id = ?7 AND status = 'taken' AND credits_day IS NULL))";
  const gate = db
    .prepare(
      'INSERT INTO quota_month (month, credits, last_token) SELECT ?1, ?2, ?3 ' +
        `WHERE ?2 <= ?4 AND COALESCE(${dayCredits}, 0) + ?2 <= ?5 AND ${rowOk} ` +
        `ON CONFLICT (month) DO UPDATE SET credits = credits + ?2, last_token = ?3 WHERE credits + ?2 <= ?4 AND COALESCE(${dayCredits}, 0) + ?2 <= ?5 AND ${rowOk} ` +
        'RETURNING credits',
    )
    .bind(month, amount, t, caps.creditsMonth, caps.creditsDay, day, row?.id ?? null);
  const dayRaise = db
    .prepare(
      'INSERT INTO quota_global (day, readings, credits) SELECT ?1, 0, ?2 WHERE (SELECT last_token FROM quota_month WHERE month = ?3) = ?4 ' +
        'ON CONFLICT (day) DO UPDATE SET credits = credits + ?2 RETURNING credits',
    )
    .bind(day, amount, month, t);
  const writes = [gate, dayRaise];
  if (row)
    writes.push(
      db
        .prepare(
          'UPDATE visitor_nodes SET credits_day = ?1, credits_month = ?2, wished_credits = ?3, billed_credits = ?4 ' +
            "WHERE id = ?5 AND status = 'taken' AND credits_day IS NULL AND (SELECT last_token FROM quota_month WHERE month = ?2) = ?6 RETURNING id",
        )
        .bind(day, month, row.wished, row.billed, row.id, t),
    );
  const [first] = await db.batch(writes);
  if (rows(first).length) return { ok: true };
  const u = await usage(db, '', day, month);
  if (row) {
    const r = await getRow(db, row.id);
    if (!r || r.status !== 'taken' || r.credits_day !== null) return { ok: false, reason: 'row' };
  }
  return { ok: false, reason: u.creditsDay + amount > caps.creditsDay ? 'day' : 'month' };
}

const LANE_COLS = {
  wished: { credits: 'wished_credits', refunded: 'wished_refunded_ms' },
  billed: { credits: 'billed_credits', refunded: 'billed_refunded_ms' },
} as const;

/** Gives back one lane's credits (a create that failed, a draft that failed), once: the row records it, so a second
 *  refund of the same lane changes nothing. It lowers the same day and month the take raised, and no counter goes
 *  below 0. Returns whether this call gave them back. */
export async function refundCredits(db: D1Like, id: string, lane: Lane, now: number): Promise<boolean> {
  const c = LANE_COLS[lane];
  need(c !== undefined, 'lane');
  const t = token();
  const share = `(SELECT ${c.credits} FROM visitor_nodes WHERE id = ?1)`;
  const mine = '(SELECT %c FROM visitor_nodes WHERE id = ?1 AND refund_token = ?2)';
  const [guard] = await db.batch([
    db
      .prepare(
        `UPDATE visitor_nodes SET ${c.refunded} = ?3, refund_token = ?2 WHERE id = ?1 AND ${c.credits} > 0 AND ${c.refunded} IS NULL AND credits_day IS NOT NULL RETURNING id`,
      )
      .bind(id, t, now),
    db.prepare(`UPDATE quota_global SET credits = MAX(0, credits - ${share}) WHERE day = ${mine.replace('%c', 'credits_day')}`).bind(id, t),
    db.prepare(`UPDATE quota_month SET credits = MAX(0, credits - ${share}) WHERE month = ${mine.replace('%c', 'credits_month')}`).bind(id, t),
  ]);
  return rows(guard).length === 1;
}

export interface Usage { visitorReadings: number; allReadings: number; creditsDay: number; creditsMonth: number; callsDay: number }
/** What has been spent: this visitor's readings today, the room's readings, credits and arbiter calls today, and this
 *  month's credits.
 *  A blank hash reads the room's figures only. */
export async function usage(db: D1Like, emailHash: string, day: string, month: string): Promise<Usage> {
  const r = await db
    .prepare(
      'SELECT COALESCE((SELECT readings FROM quota_day WHERE email_hash = ?1 AND day = ?2), 0) AS visitorReadings, ' +
        'COALESCE((SELECT readings FROM quota_global WHERE day = ?2), 0) AS allReadings, ' +
        'COALESCE((SELECT credits FROM quota_global WHERE day = ?2), 0) AS creditsDay, ' +
        'COALESCE((SELECT credits FROM quota_month WHERE month = ?3), 0) AS creditsMonth, ' +
        'COALESCE((SELECT calls FROM quota_global WHERE day = ?2), 0) AS callsDay',
    )
    .bind(emailHash, day, month)
    .first<Usage>();
  return r ?? { visitorReadings: 0, allReadings: 0, creditsDay: 0, creditsMonth: 0, callsDay: 0 };
}

// ---- Rows -----------------------------------------------------------------------------------------------------

export interface NewReading {
  emailHash: string;
  now: number;
  /** The day the reading was reserved against (what reserveReading was given). */
  readingDay: string;
  laneHeadSeq: number;
  wishJson: string;
  arbiterJson: string;
  branch?: string | null;
  claudeIn?: number;
  claudeOut?: number;
}

/** Stores a reading as a `read` row and returns its id and seq. The seq is taken inside the INSERT as MAX(seq)+1, so
 *  there is no gap between choosing and writing it: D1 runs one write at a time, so two readings land one after the
 *  other and get n and n+1, and a gap could only come from a deleted row, which nothing here does. UNIQUE(seq) is the
 *  backstop: a race that somehow slipped past would throw rather than share a number. A refused reading never reaches
 *  this call (reserveReading said no first), so it never takes a seq. */
export async function insertReading(db: D1Like, r: NewReading): Promise<{ id: string; seq: number }> {
  need(HASH.test(r.emailHash) && DAY.test(r.readingDay), 'reading');
  const row = await db
    .prepare(
      'INSERT INTO visitor_nodes (id, seq, email_hash, created_ms, reading_day, status, lane_head_seq, wish_json, arbiter_json, branch, claude_in, claude_out) ' +
        "SELECT printf('v%03d', n), n, ?1, ?2, ?3, 'read', ?4, ?5, ?6, ?7, ?8, ?9 FROM (SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM visitor_nodes) " +
        'RETURNING id, seq',
    )
    .bind(r.emailHash, r.now, r.readingDay, r.laneHeadSeq, r.wishJson, r.arbiterJson, r.branch ?? null, r.claudeIn ?? 0, r.claudeOut ?? 0)
    .first<{ id: string; seq: number }>();
  if (!row) throw new Error('the reading was not stored');
  return row;
}

export const getRow = (db: D1Like, id: string): Promise<VisitorRow | null> =>
  db.prepare('SELECT * FROM visitor_nodes WHERE id = ?1').bind(id).first<VisitorRow>();

/** The row only if it is this visitor's: another's id reads as missing, so the api can answer 404 for both. */
export const getRowFor = (db: D1Like, id: string, emailHash: string): Promise<VisitorRow | null> =>
  db.prepare('SELECT * FROM visitor_nodes WHERE id = ?1 AND email_hash = ?2').bind(id, emailHash).first<VisitorRow>();

/** This visitor's latest row, or null: what the room page shows them on return (a reading to take, drafts rendering). */
export const latestRowFor = (db: D1Like, emailHash: string): Promise<VisitorRow | null> =>
  db.prepare('SELECT * FROM visitor_nodes WHERE email_hash = ?1 ORDER BY seq DESC LIMIT 1').bind(emailHash).first<VisitorRow>();

/** This visitor's latest unfinished row (a reading to take, a take landing, drafts rendering), or null: what the
 *  wishbox picks up. An older unfinished row behind a newer finished one is still found. */
export const latestOpenRowFor = (db: D1Like, emailHash: string): Promise<VisitorRow | null> =>
  db
    .prepare("SELECT * FROM visitor_nodes WHERE email_hash = ?1 AND status IN ('read', 'taken', 'rendering') ORDER BY seq DESC LIMIT 1")
    .bind(emailHash)
    .first<VisitorRow>();

/** Rows in these statuses, in seq order. */
export async function rowsWithStatus(db: D1Like, statuses: readonly Status[]): Promise<VisitorRow[]> {
  need(statuses.length > 0 && statuses.every((s) => STATUSES.includes(s)), 'statuses');
  return rows(await db.prepare(`SELECT * FROM visitor_nodes WHERE status IN (${statuses.map((s) => `'${s}'`).join(', ')}) ORDER BY seq`).all<VisitorRow>());
}

/** The rows that stand in the room's world (LANE_STATUSES), in seq order: what world.ts replays. */
export const takenRows = (db: D1Like): Promise<VisitorRow[]> => rowsWithStatus(db, LANE_STATUSES);

const LANE_IN = `(${LANE_STATUSES.map((s) => `'${s}'`).join(', ')})`;

/** The lane's last taken seq: what a new reading records as lane_head_seq (0 when the lane is empty). */
export async function laneHeadSeq(db: D1Like): Promise<number> {
  const r = await db.prepare(`SELECT COALESCE(MAX(seq), 0) AS head FROM visitor_nodes WHERE status IN ${LANE_IN}`).first<{ head: number }>();
  return r?.head ?? 0;
}

/** The columns a patch may set. Never status (moveStatus), seq, the owner, or the credit and refund records (their own
 *  functions). */
const PATCHABLE = [
  'witnessed_at', 'branch', 'claude_in', 'claude_out',
  'wished_task_id', 'wished_status', 'wished_clip_key', 'billed_task_id', 'billed_status', 'billed_clip_key', 'promoted_as',
] as const;
export type Patch = Partial<Record<(typeof PATCHABLE)[number], string | number | null>>;

function setClause(patch: Patch, from: number): { sql: string; args: (string | number | null)[] } {
  const keys = Object.keys(patch);
  need(keys.every((k) => (PATCHABLE as readonly string[]).includes(k)), 'patch');
  return { sql: keys.map((k, i) => `${k} = ?${from + i}`).join(', '), args: keys.map((k) => (patch as Record<string, string | number | null>)[k]) };
}

/** Sets fields on a row without touching its status. Returns whether the row exists. */
export async function updateRow(db: D1Like, id: string, patch: Patch): Promise<boolean> {
  const { sql, args } = setClause(patch, 2);
  if (!sql) return (await getRow(db, id)) !== null;
  return (await db.prepare(`UPDATE visitor_nodes SET ${sql} WHERE id = ?1 RETURNING id`).bind(id, ...args).all()).results?.length === 1;
}

/** Claims a poll of a rendering row if the last one was at least `gapMs` ago, atomically, so two requests at once
 *  cannot both poll. Returns the row as the claim left it (null: no claim), so the poll works from what the database
 *  holds now, never from a copy read earlier. */
export const claimPoll = (db: D1Like, id: string, now: number, gapMs: number): Promise<VisitorRow | null> =>
  db
    .prepare("UPDATE visitor_nodes SET last_polled_ms = ?2 WHERE id = ?1 AND status = 'rendering' AND last_polled_ms + ?3 <= ?2 RETURNING *")
    .bind(id, now, gapMs)
    .first<VisitorRow>();

const CLIP_COL: Readonly<Record<Lane, string>> = { wished: 'wished_clip_key', billed: 'billed_clip_key' };

/** Gives a rendering row's lane its clip key if it has none yet, and returns the key the row holds afterwards: the
 *  first poller's key wins and every later one writes to it, so a stored key never changes and the object under it is
 *  the clip. */
export async function claimClipKey(db: D1Like, id: string, lane: Lane, key: string): Promise<string | null> {
  const col = CLIP_COL[lane];
  need(col !== undefined, 'lane');
  // Only a rendering row takes a new key: a hidden one (taken down mid-render) never gains one after the hide.
  await db.prepare(`UPDATE visitor_nodes SET ${col} = ?2 WHERE id = ?1 AND ${col} IS NULL AND status = 'rendering'`).bind(id, key).run();
  const r = await db.prepare(`SELECT ${col} AS key FROM visitor_nodes WHERE id = ?1`).bind(id).first<{ key: string | null }>();
  return r?.key ?? null;
}

/** A draft is in R2: the lane succeeded. Refused (false) when the row was taken down while the clip uploaded: in the same
 *  breath the lane's clip key is cleared, so nothing in the row names the object the caller is about to delete. The
 *  guard is part of the UPDATE, so a hide that lands at any moment before it cannot be missed. */
export async function recordClip(db: D1Like, id: string, lane: Lane): Promise<boolean> {
  const col = CLIP_COL[lane];
  need(col !== undefined, 'lane');
  const done = await db.prepare(`UPDATE visitor_nodes SET ${lane}_status = 'succeeded' WHERE id = ?1 AND status <> 'hidden' RETURNING id`).bind(id).all();
  if (done.results?.length === 1) return true;
  await db.prepare(`UPDATE visitor_nodes SET ${col} = NULL WHERE id = ?1 AND status = 'hidden'`).bind(id).run();
  return false;
}

/** Ends a rendering row whose drafts ran out of time: each lane not yet terminal fails (its credits stay counted) and
 *  the row is done, in one statement guarded by status. Returns the row, or null if it was no longer rendering. */
export function expireRendering(db: D1Like, id: string): Promise<VisitorRow | null> {
  const end = (c: string) => `${c} = CASE WHEN ${c} IN ('succeeded', 'failed') THEN ${c} ELSE 'failed' END`;
  return db
    .prepare(`UPDATE visitor_nodes SET status = 'done', ${end('wished_status')}, ${end('billed_status')} WHERE id = ?1 AND status = 'rendering' RETURNING *`)
    .bind(id)
    .first<VisitorRow>();
}

/** Where each status may come from. A move is an UPDATE conditional on the current status being one of these, so the
 *  database refuses a double take or a move off a finished row. */
export const MOVES_INTO: Readonly<Record<Status, readonly Status[]>> = {
  read: [],
  taken: ['read'],
  left: ['read'],
  failed: ['read', 'taken', 'rendering'],
  rendering: ['taken'],
  done: ['rendering'],
  promoted: ['done'],
  // Aaron's takedown (engine room hide). Moderation overrides the witness rule: a witnessed wish leaves the world.
  hidden: ['done', 'promoted', 'rendering'],
};

export type MoveResult = { moved: true; row: VisitorRow } | { moved: false; reason: 'missing' | 'owner' | 'status' | 'stale' };
export interface MoveOpts {
  /** Only this visitor's row moves. */
  emailHash?: string;
  /** Only from these statuses (each one MOVES_INTO allows): a caller that knows which status it saw names it, so a
   *  move meant for a `read` row can never catch the same row after another request took it. Default: any allowed. */
  from?: readonly Status[];
  /** Only a row whose credits are (true) or are not (false) recorded: what tells a paid take from an unpaid one. */
  paid?: boolean;
}

/** Moves a row to `to` if it is in a status that may move there, applying the patch in the same statement. Taking a row
 *  (`taken`) also needs the lane not to have moved since the reading: its lane_head_seq must still equal the lane's
 *  last taken seq, checked in the same UPDATE, so two readings made at the same head cannot both be taken. When it
 *  refuses it says why (read after the fact, for the message only). */
export async function moveStatus(db: D1Like, id: string, to: Status, patch: Patch = {}, opts: MoveOpts = {}): Promise<MoveResult> {
  need((STATUSES as readonly string[]).includes(to), 'status');
  const { sql, args } = setClause(patch, 3);
  const allowed = opts.from ?? MOVES_INTO[to];
  need(allowed.every((s) => MOVES_INTO[to].includes(s)), 'move');
  const from = allowed.map((s) => `'${s}'`).join(', ') || "''";
  const params: (string | number | null)[] = [id, to, ...args];
  let where = `id = ?1 AND status IN (${from})`;
  if (opts.emailHash !== undefined) {
    params.push(opts.emailHash);
    where += ` AND email_hash = ?${params.length}`;
  }
  if (opts.paid !== undefined) where += ` AND credits_day IS ${opts.paid ? 'NOT ' : ''}NULL`;
  if (to === 'taken') where += ` AND lane_head_seq = (SELECT COALESCE(MAX(seq), 0) FROM visitor_nodes WHERE status IN ${LANE_IN})`;
  const moved = await db.prepare(`UPDATE visitor_nodes SET status = ?2${sql ? ', ' + sql : ''} WHERE ${where} RETURNING *`).bind(...params).first<VisitorRow>();
  if (moved) return { moved: true, row: moved };
  const now = await getRow(db, id);
  if (!now) return { moved: false, reason: 'missing' };
  if (opts.emailHash !== undefined && now.email_hash !== opts.emailHash) return { moved: false, reason: 'owner' };
  if (!allowed.includes(now.status)) return { moved: false, reason: 'status' };
  if (opts.paid !== undefined && (now.credits_day !== null) !== opts.paid) return { moved: false, reason: 'status' };
  return { moved: false, reason: 'stale' };
}
