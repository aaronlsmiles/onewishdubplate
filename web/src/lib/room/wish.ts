// The room's wish path (sub-plan D3), as plain functions the api routes call with the Worker's deps (live.ts) and the
// tests call with fakes. A reading is one synchronous request: the Worker has no wall-clock limit while the client is
// connected, so the arbiter is awaited here and never moved into waitUntil. A client that drops cancels the call; the
// reading was reserved first, so it stays spent.
//
// Every answer is JSON: { ok: true, ... } or { ok: false, error: <code>, message: <the plain line the page shows> }.
// Nothing returned carries a prompt, a task id, an email hash or a secret.
import { ArbiterDeclined, ArbiterInvalid, callArbiter, WishBanned, wishIsBanned, wishMixesScripts, type ArbiterClient } from '@owd/engine/arbiter';
import { BannedListError, compileBanned } from '@owd/engine/banned';
import { secondsFor, seedFor, RENDER_MODEL } from '@owd/engine/chain';
import { arbiterRequest } from '@owd/engine/request';
import { imageToVideoBody, RequestError, videoCredits } from '@owd/engine/runway';
import { ArbiterOut, Wish, type World } from '@owd/engine/schema';
import { VISITOR_ID } from '@owd/engine/world-core';
import type { D1Like } from './d1';
import {
  capsFromEnv, claimClipKey, claimPoll, dbFrom, expireRendering, getRow, getRowFor, insertReading, LANES, laneTerminal, latestOpenRowFor, latestRowFor, moveStatus, refundCredits, refundReading,
  recordClip, refundReadingRow, reserveCredits, reserveReading, rowsWithStatus, takenRows, updateRow, usage, utcDay, utcMonth,
  type Caps, type Lane, type LaneState, type Patch, type VisitorRow,
} from './db';
import type { RoomEnv, Viewer } from './gate';
import { acceptableJson, readBody } from './origin';
import { RunwayCallError, type RoomRunway } from './runway';
import { isR2, startFrame, storeClip, type FixedLength, type R2Like } from './store';
import { MESSAGES, visitorDayLine, type ErrorCode } from './messages';
import { ledger, roomClipUrl, roomWorldFromRows, ROOM_START, standingGrants, laneBranch, type RoomWorld } from './world';
import { roomPrefixFrom, type RoomPrefix } from './prefix';

// ---- Messages -------------------------------------------------------------------------------------------------

// The lines the page shows live in messages.ts (no engine imports, so the e2e and the page can read them); re-exported here, where the handlers use them.
export { MESSAGES, visitorDayLine, type ErrorCode } from './messages';

const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const fail = (status: number, error: ErrorCode, extra: Record<string, unknown> = {}, message?: string): Response =>
  json(status, { ok: false, error, message: message ?? MESSAGES[error as keyof typeof MESSAGES], ...extra });
/** Logs which step went wrong and the error's name: never its message, which could quote a wish, a prompt or a key. */
const warn = (step: string, err?: unknown) => console.warn('room', step, (err as Error | undefined)?.name ?? '');

// ---- Deps and configuration -----------------------------------------------------------------------------------

export interface WishDeps {
  env: RoomEnv;
  now: () => number;
  /** The canonical world (src/data/world.json, parsed). */
  world: World;
  laws: string;
  arbiter: (env: RoomEnv) => ArbiterClient | null;
  runway: (env: RoomEnv) => RoomRunway | null;
  /** For downloading a finished draft from Runway's output URL. */
  fetch: typeof fetch;
  fixedLength: FixedLength;
  /** 32 hex characters (128 bits) from a CSPRNG: the unguessable part of a room clip's key. */
  randomHex: () => string;
  /** The Worker's ctx.waitUntil, for work that runs after the response (the room pass). Absent: that work is skipped. */
  waitUntil?: (p: Promise<unknown>) => void;
}

/** The two probes a take renders: 2 s wished and 3 s billed at Gen-4.5, 60 credits (call 73). */
export const LANE_CREDITS: Readonly<Record<Lane, number>> = {
  wished: videoCredits(RENDER_MODEL, secondsFor('probe', 'wished')),
  billed: videoCredits(RENDER_MODEL, secondsFor('probe', 'billed')),
};
export const TAKE_CREDITS = LANE_CREDITS.wished + LANE_CREDITS.billed;
/** A row is polled at Runway at most this often, whoever asks. */
export const POLL_GAP_MS = 3000;
/** The rendering rows one room pass advances: enough to keep the lane moving, few enough to stay quick. */
export const PASS_ROWS = 3;
/** A take that has sat in `taken` this long has lost its request (a Worker that died between the take and its creates). */
export const SWEEP_AFTER_MS = 5 * 60_000;

/** Each closed-room reason is logged once per isolate, not on every request. */
const logged = new Set<string>();
const warnOnce = (what: string) => {
  if (logged.has(what)) return;
  logged.add(what);
  console.warn('room closed:', what);
};

/** The banned list, compiled once per isolate (per value, so a changed secret is picked up). Null when it is unset,
 *  blank, holds no pattern or does not compile: the paid path never runs without it. */
let banned: { src: string; list: RegExp[] | null } | null = null;
export function bannedFrom(env: RoomEnv): RegExp[] | null {
  const src = env.OWD_BANNED;
  if (typeof src !== 'string') return null;
  if (banned?.src !== src) {
    let list: RegExp[] | null;
    try {
      list = compileBanned(src);
    } catch (err) {
      if (!(err instanceof BannedListError)) throw err;
      warn('banned list does not compile', err);
      list = null;
    }
    banned = { src, list: list && list.length > 0 ? list : null };
  }
  return banned.list;
}

const dbOf = (env: RoomEnv): D1Like | null => {
  try {
    return dbFrom(env);
  } catch {
    return null;
  }
};

interface Open {
  db: D1Like;
  media: R2Like;
  banned: RegExp[];
  arbiter: ArbiterClient;
  runway: RoomRunway;
  caps: Caps;
}

const hasKey = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

/** What the paid path needs and this env lacks, by name (never a value); empty means the room is open. It reads the
 *  config only and builds no client, so the page can say whether the room is open without making an SDK. */
function missingFrom(env: RoomEnv): string[] {
  if (env.OWD_ROOM_OPEN !== '1') return ['the switch'];
  const parts: [boolean, string][] = [
    [dbOf(env) !== null, 'DB'],
    [isR2(env.MEDIA), 'MEDIA'],
    [bannedFrom(env) !== null, 'OWD_BANNED'],
    [hasKey(env.ANTHROPIC_API_KEY), 'ANTHROPIC_API_KEY'],
    [hasKey(env.RUNWAYML_API_SECRET), 'RUNWAYML_API_SECRET'],
    [roomPrefixFrom(env) !== null, 'OWD_ROOM_PREFIX'],
  ];
  return parts.filter(([ok]) => !ok).map(([, name]) => name);
}
/** Whether the wish path would run: the switch says "1" and every part it needs is there. */
export const roomIsOpen = (env: RoomEnv): boolean => missingFrom(env).length === 0;

/** The room is open only when the switch says "1" and everything the paid path needs is there: the banned list, both
 *  keys, D1, R2 and the stage's clip prefix. Anything missing closes it with the same 503, and the log names which
 *  part (never a value). */
function openRoom(d: WishDeps): Open | null {
  const missing = missingFrom(d.env);
  const db = dbOf(d.env);
  const media = isR2(d.env.MEDIA) ? d.env.MEDIA : null;
  const list = bannedFrom(d.env);
  const arbiter = missing.length ? null : d.arbiter(d.env);
  const runway = missing.length ? null : d.runway(d.env);
  if (!missing.length && !arbiter) missing.push('ANTHROPIC_API_KEY');
  if (!missing.length && !runway) missing.push('RUNWAYML_API_SECRET');
  if (missing.length || !db || !media || !list || !arbiter || !runway) {
    for (const part of missing) if (part !== 'the switch') warnOnce(`missing ${part}`);
    return null;
  }
  return { db, media, banned: list, arbiter, runway, caps: capsFromEnv(d.env) };
}

async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!acceptableJson(request)) return null;
  const text = await readBody(request);
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Which cap a take of 60 credits would pass, or null if it fits today and this month. */
const overBudget = (caps: Caps, u: { creditsDay: number; creditsMonth: number }): 'budget_day' | 'budget_month' | null =>
  u.creditsDay + TAKE_CREDITS > caps.creditsDay ? 'budget_day' : u.creditsMonth + TAKE_CREDITS > caps.creditsMonth ? 'budget_month' : null;
const leftToday = async (db: D1Like, caps: Caps, hash: string, now: number): Promise<number> =>
  Math.max(0, caps.readingsVisitor - (await usage(db, hash, utcDay(now), utcMonth(now))).visitorReadings);

/** The lane as the rows stand now: the world, and the head seq it was built from. Both come from one read, so the
 *  freshness a reading records is exactly the lane the arbiter was shown. */
async function snapshot(db: D1Like, world: World): Promise<{ rw: RoomWorld; headSeq: number }> {
  const rows = await takenRows(db);
  // The head is the last taken seq, skipped rows included: it is what the take's freshness check compares in SQL.
  return { rw: replay(world, rows), headSeq: rows.at(-1)?.seq ?? 0 };
}

/** The room's world from the lane's rows, with any row that could not be replayed logged by id (a bug, not the
 *  visitor's doing) and left out. */
function replay(world: World, rows: readonly VisitorRow[]): RoomWorld {
  const rw = roomWorldFromRows(world, rows);
  for (const id of rw.skipped) console.warn('room', 'row skipped in the replay', id);
  return rw;
}

// ---- POST /api/reading ----------------------------------------------------------------------------------------

export const WISH_TEXT_MAX = 400;
export const WISH_FIELD_MAX = 120;

/** The form's fields, cleaned the engine's way (control characters out), trimmed, and held to the room's lengths. */
function wishFrom(body: Record<string, unknown>): Wish | 'bad_request' | 'wish_length' | 'field_length' {
  const field = (v: unknown): string | null | undefined => (v === undefined || v === null ? null : typeof v === 'string' ? v : undefined);
  const text = body.text;
  const paid = field(body.paid_by);
  const term = field(body.term);
  if (typeof text !== 'string' || paid === undefined || term === undefined) return 'bad_request';
  // The schema strips control characters and caps each field at 500; past that cap, say which field is too long.
  const raw = Wish.safeParse({ text, paid_by: paid, term });
  if (!raw.success) return Wish.shape.text.safeParse(text).success ? 'field_length' : 'wish_length';
  const t = raw.data.text.trim();
  const p = raw.data.paid_by?.trim() || null;
  const m = raw.data.term?.trim() || null;
  if (t.length < 1 || t.length > WISH_TEXT_MAX) return 'wish_length';
  if ((p?.length ?? 0) > WISH_FIELD_MAX || (m?.length ?? 0) > WISH_FIELD_MAX) return 'field_length';
  return { text: t, paid_by: p, term: m };
}

export async function postReading(request: Request, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const room = openRoom(d);
  if (!room) return fail(503, 'closed');
  const body = await jsonBody(request);
  if (!body) return fail(400, 'bad_request');
  const wish = wishFrom(body);
  if (typeof wish === 'string') return fail(400, wish);
  // Checked on the cleaned wish (what the arbiter would see), folded by the engine, so neither a hidden character nor
  // a look-alike letter gets a banned word through. Nothing is reserved and nothing is called.
  if (wishIsBanned(wish, room.banned)) return fail(422, 'banned');
  if (wishMixesScripts(wish)) return fail(422, 'mixed_script');
  const frame = await startFrame(room.media).catch((err: unknown) => (warn('start frame', err), null));
  if (!frame) {
    warnOnce('the start frame is missing');
    return fail(503, 'closed');
  }

  const now = d.now();
  const day = utcDay(now);
  const { db, caps } = room;
  // A reading the room could not pay to take is never made: nothing is reserved and nothing is called.
  const broke = overBudget(caps, await usage(db, '', day, utcMonth(now)));
  if (broke) return fail(429, broke);
  // The snapshot comes before the call (the controller's ruling): a take made while the arbiter thinks makes this
  // reading's lane_head_seq stale, so its own take is refused rather than landing on a world it never saw.
  const { rw, headSeq } = await snapshot(db, d.world);
  const reserved = await reserveReading(db, caps, viewer.emailHash, day);
  if (!reserved.ok) return reserved.reason === 'visitor' ? fail(429, 'visitor_day', { left: 0 }, visitorDayLine(caps.readingsVisitor)) : fail(429, 'room_day');

  let answered = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let out: ArbiterOut;
  try {
    out = await callArbiter(room.arbiter, arbiterRequest(rw.world, laneBranch(rw), wish, d.world.genesis.mode, frame.arbiter, { imageFrom: ROOM_START }), {
      laws: d.laws,
      banned: room.banned,
      onCall: (c) => {
        answered++;
        tokensIn += c.input_tokens + (c.cache_creation_input_tokens ?? 0) + (c.cache_read_input_tokens ?? 0);
        tokensOut += c.output_tokens;
      },
    });
  } catch (err) {
    warn('arbiter', err);
    if (err instanceof ArbiterDeclined) return fail(422, 'declined', { left: await leftToday(db, caps, viewer.emailHash, now) });
    if (err instanceof ArbiterInvalid) return fail(502, 'unclear', { left: await leftToday(db, caps, viewer.emailHash, now) });
    if (err instanceof WishBanned) {
      await refundReading(db, viewer.emailHash, day);
      return fail(422, 'banned');
    }
    // No answer came back at all: the reading is given back. Once one answer came (and was paid for), it stays spent.
    if (answered === 0) {
      await refundReading(db, viewer.emailHash, day);
      return fail(503, 'unreachable', { left: await leftToday(db, caps, viewer.emailHash, now) });
    }
    return fail(502, 'cut_off', { left: await leftToday(db, caps, viewer.emailHash, now) });
  }

  const { id } = await insertReading(db, {
    emailHash: viewer.emailHash, now, readingDay: day, laneHeadSeq: headSeq,
    wishJson: JSON.stringify(wish), arbiterJson: JSON.stringify(out), branch: laneBranch(rw), claudeIn: tokensIn, claudeOut: tokensOut,
  });
  const fork = out.verdict === 'fork';
  return json(200, {
    ok: true, id, wish: wish.text, reading: out.reading, paid_by: out.fields.paid_by, term: out.fields.term, verdict: out.verdict,
    // Where it would go: after the lane's head. A fork leaves from there and stops the grant it contradicts.
    after: rw.visitors.at(-1)?.id ?? ROOM_START,
    ...(fork ? { forks_from: rw.visitors.at(-1)?.id ?? ROOM_START, contradicts: out.contradicts } : {}),
    left: await leftToday(db, caps, viewer.emailHash, now),
  });
}

// ---- POST /api/take -------------------------------------------------------------------------------------------

const laneCols = (lane: Lane) =>
  ({ task: `${lane}_task_id`, status: `${lane}_status`, clip: `${lane}_clip_key` }) as const;
const laneState = (row: VisitorRow, lane: Lane): LaneState | null => row[`${lane}_status`];

/** The lanes' states as the page sees them, with a clip URL once it is in R2 (never for a wish taken down). No task id. */
function lanesView(row: VisitorRow): Record<Lane, { status: LaneState | null; url?: string }> {
  const one = (lane: Lane) => {
    const status = laneState(row, lane);
    const key = row[`${lane}_clip_key`];
    const url = status === 'succeeded' && key && row.status !== 'hidden' ? roomClipUrl(key) : null;
    return url ? { status, url } : { status };
  };
  return { wished: one('wished'), billed: one('billed') };
}

const notTakeable = (row: VisitorRow): Response =>
  row.status === 'left' ? fail(409, 'left') : row.status === 'failed' || row.status === 'hidden' ? fail(409, 'gone') : fail(409, 'taken');

/** The answer for a row some other request moved first: what it is now, read again. */
async function standing(db: D1Like, id: string, viewer: Viewer): Promise<Response> {
  const now = await getRowFor(db, id, viewer.emailHash);
  return now ? notTakeable(now) : fail(404, 'not_found');
}

const takenView = (row: VisitorRow): Response => json(200, { ok: true, id: row.id, status: row.status, lanes: lanesView(row) });

export async function postTake(request: Request, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const room = openRoom(d);
  if (!room) return fail(503, 'closed');
  const body = await jsonBody(request);
  if (!body || typeof body.id !== 'string' || !VISITOR_ID.test(body.id)) return fail(400, 'bad_request');
  const { db, caps } = room;
  const owner = { emailHash: viewer.emailHash };
  const row = await getRowFor(db, body.id, viewer.emailHash);
  if (!row) return fail(404, 'not_found');
  if (row.status !== 'read') return notTakeable(row);
  const frame = await startFrame(room.media).catch((err: unknown) => (warn('start frame', err), null));
  if (!frame) {
    warnOnce('the start frame is missing');
    return fail(503, 'closed');
  }
  const out = ArbiterOut.parse(JSON.parse(row.arbiter_json));
  const now = d.now();
  const day = utcDay(now);
  const month = utcMonth(now);
  const left = () => leftToday(db, caps, viewer.emailHash, now);

  // A read-only look at the budget first, so a take that can't be paid for never enters the world even briefly. Only
  // a row still in `read` is ended: a second submit of the same row, arriving after the first took it, finds it taken
  // and must neither fail it nor give its reading back.
  const early = overBudget(caps, await usage(db, '', day, month));
  if (early) {
    if (!(await moveStatus(db, row.id, 'failed', {}, { ...owner, from: ['read'] })).moved) return standing(db, row.id, viewer);
    await refundReadingRow(db, row.id, now);
    return fail(429, `${early}_refunded` as const, { left: await left() });
  }
  const taken = await moveStatus(db, row.id, 'taken', { witnessed_at: new Date(now).toISOString() }, { ...owner, from: ['read'] });
  if (!taken.moved) {
    if (taken.reason === 'stale') {
      if (!(await moveStatus(db, row.id, 'left', {}, { ...owner, from: ['read'] })).moved) return standing(db, row.id, viewer);
      await refundReadingRow(db, row.id, now);
      return fail(409, 'stale', { left: await left() });
    }
    if (taken.reason === 'status') return standing(db, row.id, viewer);
    return fail(404, 'not_found');
  }
  // From here the row is in the world. A failure anywhere below must not leave it `taken` for the sweeper alone.
  try {
    return await payAndRender(db, room, row.id, out, frame.dataUri, { day, month, now }, viewer, left);
  } catch (err) {
    warn('take', err);
    try {
      const stuck = await getRow(db, row.id);
      if (stuck?.status === 'taken') await unstick(db, stuck, now);
      let after = await settle(db, row.id);
      // A failed row that never paid owes its reading back. The move to `failed` and the refund are two writes, so a D1
      // error between them leaves the row failed and unrefunded; the refund is guarded in D1 (once, by whoever gets
      // there), so it is tried again here before the answer is chosen.
      if (after?.status === 'failed' && after.credits_day === null && after.reading_refunded_ms === null) {
        await refundReadingRow(db, row.id, now);
        after = await getRow(db, row.id);
      }
      if (after?.status === 'rendering' || after?.status === 'done') return takenView(after);
      // 409, not 503: the reading is over and refunded, and the island offers Take again only on a 5xx.
      if (after?.status === 'failed' && after.reading_refunded_ms !== null) return fail(409, 'take_broke', { left: await left() });
    } catch (again) {
      warn('take recovery', again);
    }
    throw err;
  }
}

/** The take's paid half: the credits, then the two creates, then `rendering`. Every move here starts from `taken`. */
async function payAndRender(
  db: D1Like, room: Open, id: string, out: ArbiterOut, dataUri: string, at: { day: string; month: string; now: number }, viewer: Viewer,
  left: () => Promise<number>,
): Promise<Response> {
  const fromTaken = { emailHash: viewer.emailHash, from: ['taken'] as const };
  const paid = await reserveCredits(db, room.caps, at.day, at.month, TAKE_CREDITS, { id, ...LANE_CREDITS });
  if (!paid.ok) {
    // The budget went between the look and the take, or the row stopped being an unpaid `taken` row (the sweeper got
    // there): the wish leaves the world again, and the reading is given back, once, by whichever got there.
    const moved = (await moveStatus(db, id, 'failed', {}, fromTaken)).moved;
    if (moved) await refundReadingRow(db, id, at.now);
    if (paid.reason === 'row') {
      const now = await getRowFor(db, id, viewer.emailHash);
      if (now?.status === 'failed' && now.reading_refunded_ms !== null) return fail(409, 'gone_refunded', { left: await left() });
      return now ? notTakeable(now) : fail(404, 'not_found');
    }
    if (!moved) return standing(db, id, viewer);
    return fail(429, paid.reason === 'month' ? 'budget_month_refunded' : 'budget_day_refunded', { left: await left() });
  }

  // Two creates, side by side, never retried. A create that made no task gives that lane's credits back. Both are
  // settled before anything else runs, so a failure in one never leaves the other writing after the recovery.
  const seed = seedFor(id, 0);
  const prompts: Record<Lane, string> = { wished: out.grant.prompt, billed: out.price.prompt };
  const results = await Promise.allSettled(
    LANES.map(async (lane) => {
      const cols = laneCols(lane);
      const failLane = async (refund: boolean) => {
        if (refund) await refundCredits(db, id, lane, at.now);
        await updateRow(db, id, { [cols.status]: 'failed' } as Patch);
      };
      let reqBody;
      try {
        reqBody = imageToVideoBody({ model: RENDER_MODEL, promptImage: dataUri, promptText: prompts[lane], duration: secondsFor('probe', lane), seed });
      } catch (err) {
        if (!(err instanceof RequestError)) throw err;
        warn(`${lane} request`, err);
        return failLane(true);
      }
      let task;
      try {
        task = await room.runway.create(reqBody);
      } catch (err) {
        warn(`${lane} create`, err);
        return failLane(err instanceof RunwayCallError && err.refused);
      }
      await updateRow(db, id, { [cols.task]: task.id, [cols.status]: 'pending' } as Patch);
    }),
  );
  const broke = results.find((r) => r.status === 'rejected');
  if (broke) throw (broke as PromiseRejectedResult).reason;
  await moveStatus(db, id, 'rendering', {}, fromTaken);
  const after = await settle(db, id);
  return after ? takenView(after) : json(200, { ok: true, id, status: 'rendering' });
}

// ---- POST /api/leave ------------------------------------------------------------------------------------------

/** The visitor leaves their reading: `read` becomes `left`. No refund: under Gate W a reading counts whether or not it
 *  is taken. It needs no open room (it spends nothing), only the visitor's own row. */
export async function postLeave(request: Request, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const db = dbOf(d.env);
  if (!db) return fail(503, 'closed');
  const body = await jsonBody(request);
  if (!body || typeof body.id !== 'string' || !VISITOR_ID.test(body.id)) return fail(400, 'bad_request');
  const moved = await moveStatus(db, body.id, 'left', {}, { emailHash: viewer.emailHash, from: ['read'] });
  if (!moved.moved) {
    if (moved.reason === 'missing' || moved.reason === 'owner') return fail(404, 'not_found');
    const row = await getRowFor(db, body.id, viewer.emailHash);
    return row ? notTakeable(row) : fail(404, 'not_found');
  }
  return json(200, { ok: true, id: moved.row.id, status: 'left', left: await leftToday(db, capsFromEnv(d.env), viewer.emailHash, d.now()) });
}

/** Moves a rendering row to done once both lanes are terminal, and returns the row as it now stands. The caller has
 *  checked whose row it is; the move itself is guarded by status. */
async function settle(db: D1Like, id: string): Promise<VisitorRow | null> {
  const row = await getRow(db, id);
  if (row?.status === 'rendering' && LANES.every((l) => laneTerminal(laneState(row, l)))) {
    const moved = await moveStatus(db, id, 'done', {}, { from: ['rendering'] });
    return moved.moved ? moved.row : await getRow(db, id);
  }
  return row;
}

// ---- GET /api/task/:id ----------------------------------------------------------------------------------------

const RUNNING: Record<string, LaneState> = { PENDING: 'pending', THROTTLED: 'pending', RUNNING: 'running' };

/** One poll of one lane at Runway. Every failure here leaves the lane as it was, so the next poll tries again, except
 *  a task that FAILED or was CANCELLED (the lane fails and keeps its credits) and a clip over the size cap. */
async function pollLane(row: VisitorRow, lane: Lane, runway: RoomRunway, media: R2Like, prefix: RoomPrefix, db: D1Like, d: WishDeps): Promise<void> {
  const cols = laneCols(lane);
  const taskId = row[`${lane}_task_id`];
  if (!taskId || laneTerminal(laneState(row, lane))) return;
  let task;
  try {
    task = await runway.retrieve(taskId);
  } catch (err) {
    warn(`${lane} retrieve`, err);
    return;
  }
  if (task.status === 'FAILED' || task.status === 'CANCELLED') {
    await updateRow(db, row.id, { [cols.status]: 'failed' } as Patch);
    return;
  }
  if (task.status !== 'SUCCEEDED') {
    const s = RUNNING[task.status];
    if (s && s !== laneState(row, lane)) await updateRow(db, row.id, { [cols.status]: s } as Patch);
    return;
  }
  if (!task.output) return;
  // The key is made once and stored before the upload, so a retried poll writes the same object. Only a lane with no
  // key takes one; any other poller reads that key back and writes to it.
  const key = row[`${lane}_clip_key`] ?? (await claimClipKey(db, row.id, lane, `${prefix}${row.id}-${lane}-${d.randomHex()}.mp4`));
  if (!key) return;
  let stored;
  try {
    stored = await storeClip(media, key, task.output, d.fetch, d.fixedLength);
  } catch (err) {
    warn(`${lane} store`, err);
    return;
  }
  if (stored === 'stored') {
    // A wish taken down while this draft downloaded: recordClip refuses the row, and the clip that just landed goes again
    // (its key is cleared from the row), so the hide holds.
    if (!(await recordClip(db, row.id, lane))) await media.delete(key).catch((err: unknown) => warn(`${lane} delete after hide`, err));
  }
  else if (stored === 'too-large') await updateRow(db, row.id, { [cols.status]: 'failed' } as Patch);
}

export async function getTask(id: string, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const db = dbOf(d.env);
  if (!db) return fail(503, 'closed');
  if (!VISITOR_ID.test(id)) return fail(404, 'not_found');
  let row = await getRowFor(db, id, viewer.emailHash);
  if (!row) return fail(404, 'not_found');
  row = (await advance(db, row, d)) ?? row;
  return json(200, { ok: true, id: row.id, status: row.status, lanes: lanesView(row), ...(row.status === 'rendering' ? { retry_ms: POLL_GAP_MS } : {}) });
}

/** Past this long after its take, a rendering row stops waiting: Runway's drafts take a minute or two, and a task
 *  that never ends must not keep the row, its poller or the page's progress line going for ever. */
export const RENDER_DEADLINE_MS = 30 * 60_000;
const pastDeadline = (row: VisitorRow, now: number): boolean =>
  now - (Date.parse(row.witnessed_at ?? '') || row.created_ms) >= RENDER_DEADLINE_MS;

/** One claimPoll-gated poll of a rendering row: each lane retrieved and, once done, stored; then done if both lanes
 *  are terminal. The poll works from the row the claim returned, never the caller's copy. A row past its deadline is
 *  ended instead: its open lanes fail and keep their credits. Drafts already paid for finish even with the switch
 *  off: polling spends nothing. */
async function advance(db: D1Like, row: VisitorRow, d: WishDeps): Promise<VisitorRow | null> {
  if (row.status !== 'rendering') return row;
  const now = d.now();
  if (pastDeadline(row, now)) return (await expireRendering(db, row.id)) ?? (await getRow(db, row.id));
  const runway = d.runway(d.env);
  const media = isR2(d.env.MEDIA) ? d.env.MEDIA : null;
  // Without its stage's prefix the Worker has nowhere it may write a clip, so it does not poll.
  const prefix = roomPrefixFrom(d.env);
  if (!runway || !media || !prefix) return row;
  const claimed = await claimPoll(db, row.id, now, POLL_GAP_MS);
  if (!claimed) return row;
  await Promise.all(LANES.map((lane) => pollLane(claimed, lane, runway, media, prefix, db, d)));
  return settle(db, row.id);
}

/** A take whose request stopped after the row went `taken` (a Worker that died, a write that threw). Unpaid (no
 *  credits recorded), the take never happened: the row fails and its reading is given back. Paid, the wish was
 *  witnessed and stays in the world: lanes that got a task go on rendering, lanes that did not are failed, and the
 *  credits stay counted (the spend guard over-counts). Each move is guarded by status and by whether the row is paid,
 *  so a take that pays in the meantime is never failed under it. */
async function unstick(db: D1Like, row: VisitorRow, now: number): Promise<void> {
  if (row.credits_day === null) {
    if ((await moveStatus(db, row.id, 'failed', {}, { from: ['taken'], paid: false })).moved) {
      await refundReadingRow(db, row.id, now);
      return;
    }
    row = (await getRow(db, row.id)) ?? row;
    if (row.status !== 'taken') return;
  }
  const patch: Patch = {};
  for (const lane of LANES) {
    const cols = laneCols(lane);
    if (!row[`${lane}_task_id`]) Object.assign(patch, { [cols.status]: 'failed' });
    else if (laneState(row, lane) === null) Object.assign(patch, { [cols.status]: 'pending' });
  }
  if ((await moveStatus(db, row.id, 'rendering', patch, { from: ['taken'], paid: true })).moved) await settle(db, row.id);
}

export interface PassResult { swept: string[]; expired: string[]; advanced: string[] }

/** The room pass, run after a page's response (and by the cron): sweeps stuck takes, then advances up to PASS_ROWS
 *  rendering rows, whoever's they are, least recently polled first. Every step is guarded in D1, so passes that overlap
 *  (two page loads, the cron) cannot double a poll or a move. */
export async function roomPass(d: WishDeps): Promise<PassResult> {
  const db = dbOf(d.env);
  const out: PassResult = { swept: [], expired: [], advanced: [] };
  if (!db) return out;
  const now = d.now();
  for (const row of await rowsWithStatus(db, ['taken'])) {
    const since = Date.parse(row.witnessed_at ?? '') || row.created_ms;
    if (now - since < SWEEP_AFTER_MS) continue;
    // One row that throws is logged and passed over: the others are still swept.
    try {
      await unstick(db, row, now);
      out.swept.push(row.id);
    } catch (err) {
      warn(`sweep ${row.id}`, err);
    }
  }
  const all = await rowsWithStatus(db, ['rendering']);
  // Every row past its deadline is ended (cheap, no upstream call); the rest share the pass's polls.
  for (const row of all.filter((r) => pastDeadline(r, now))) {
    try {
      await expireRendering(db, row.id);
      out.expired.push(row.id);
    } catch (err) {
      warn(`expire ${row.id}`, err);
    }
  }
  const rendering = all.filter((r) => !pastDeadline(r, now)).sort((a, b) => a.last_polled_ms - b.last_polled_ms || a.seq - b.seq);
  for (const row of rendering.slice(0, PASS_ROWS)) {
    try {
      await advance(db, row, d);
      out.advanced.push(row.id);
    } catch (err) {
      warn('pass', err);
    }
  }
  return out;
}

// ---- GET /api/room --------------------------------------------------------------------------------------------

/** What the page shows of a visitor wish: their words, the reading and its fields, the verdict, where it sits on the
 *  lane, and the drafts. Never the prompts, the task ids or the email hash; the wisher is "a visitor". */
function rowView(row: VisitorRow, branch: string | undefined, parent: string | null) {
  const wish = Wish.parse(JSON.parse(row.wish_json));
  const out = ArbiterOut.parse(JSON.parse(row.arbiter_json));
  return {
    id: row.id,
    by: 'a visitor',
    status: row.status,
    wish,
    reading: out.reading,
    fields: out.fields,
    verdict: out.verdict,
    contradicts: out.contradicts,
    debt: out.debt.kind,
    grant: out.grant.text,
    price: out.price.text,
    branch: branch ?? null,
    parent,
    lanes: lanesView(row),
    /** The canonical node a promoted wish became (engine witness writes it); null until then. */
    promoted_as: row.promoted_as,
  };
}

/** Everything /api/room says and the page needs besides: the replayed world and the rows behind it. One read of the rows,
 *  so the page and the api agree. Null when the room has no database. */
export interface RoomData {
  /** The body of GET /api/room. */
  payload: ReturnType<typeof payloadOf>;
  rw: RoomWorld;
  /** The lane's rows in seq order (taken, rendering, done, promoted). */
  rows: VisitorRow[];
  /** This visitor's latest row, whatever its status (the page's "just done"). */
  latest: VisitorRow | null;
  /** This visitor's latest unfinished row (read, taken or rendering): the wishbox's. */
  mine: VisitorRow | null;
  caps: Caps;
}

/** The api's body, from the pieces. */
function payloadOf(d: WishDeps, rw: RoomWorld, rows: VisitorRow[], mine: VisitorRow | null, left: number, caps: Caps) {
  const node = (id: string) => rw.world.nodes.find((n) => n.id === id);
  const placed = new Set(rw.visitors.map((v) => v.id));
  const shown = rows.filter((r) => (r.status === 'done' || r.status === 'promoted') && placed.has(r.id));
  const own = (r: VisitorRow | null) => {
    if (!r || !['read', 'taken', 'rendering'].includes(r.status)) return null;
    try {
      return rowView(r, node(r.id)?.branch, node(r.id)?.parent ?? null);
    } catch {
      console.warn('room', 'row unreadable', r.id);
      return null;
    }
  };
  return {
    ok: true as const,
    open: roomIsOpen(d.env),
    start: ROOM_START,
    lane: laneBranch(rw),
    /** The lane's last wish: where a reading not yet taken would go. */
    head: rw.visitors.at(-1)?.id ?? ROOM_START,
    branches: rw.world.branches.filter((b) => rw.visitors.some((v) => v.branch === b.id && b.id !== 'trunk')).map((b) => ({ id: b.id, from_node: b.from_node })),
    visitors: shown.map((r) => rowView(r, node(r.id)?.branch, node(r.id)?.parent ?? null)),
    rendering: rows.filter((r) => r.status === 'taken' || r.status === 'rendering').length,
    ledger: ledger(rw),
    standing: standingGrants(rw).map((g) => g.id),
    left,
    per_day: caps.readingsVisitor,
    // The visitor's own unfinished row, so the page can pick up where they were (a reading to take, drafts rendering).
    mine: own(mine),
  };
}

export async function roomData(viewer: Viewer, d: WishDeps): Promise<RoomData | null> {
  const db = dbOf(d.env);
  if (!db) return null;
  const caps = capsFromEnv(d.env);
  const rows = await takenRows(db);
  const rw = replay(d.world, rows);
  const latest = await latestRowFor(db, viewer.emailHash);
  // The wishbox's row: an unfinished one behind a newer finished one still counts.
  const mine = latest && ['read', 'taken', 'rendering'].includes(latest.status) ? latest : await latestOpenRowFor(db, viewer.emailHash);
  // Anyone's drafts move on after this response, so the page never waits on Runway.
  d.waitUntil?.(roomPass(d).catch((err: unknown) => warn('pass', err)));
  const left = await leftToday(db, caps, viewer.emailHash, d.now());
  return { payload: payloadOf(d, rw, rows, mine, left, caps), rw, rows, latest, mine, caps };
}

/** The room page's one step before it reads the room: the visitor's own unfinished row, if it is rendering, is
 *  advanced (the same poll the task api makes), so a reload shows drafts that have finished. Nothing else is read. */
export async function advanceOwn(viewer: Viewer, d: WishDeps): Promise<void> {
  const db = dbOf(d.env);
  if (!db) return;
  const own = await latestOpenRowFor(db, viewer.emailHash);
  if (own?.status === 'rendering') await advance(db, own, d);
}

export async function getRoom(viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const data = await roomData(viewer, d);
  return data ? json(200, data.payload) : fail(503, 'closed');
}
