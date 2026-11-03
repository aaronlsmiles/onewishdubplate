// The room's wish path (sub-plan D3), as plain functions the api routes call with the Worker's deps (live.ts) and the
// tests call with fakes. A reading is one synchronous request: the Worker has no wall-clock limit while the client is
// connected, so the arbiter is awaited here and never moved into waitUntil. A client that drops cancels the call; the
// reading was reserved first, so it stays spent.
//
// Every answer is JSON: { ok: true, ... } or { ok: false, error: <code>, message: <the plain line the page shows> }.
// Nothing returned carries a prompt, a task id, an email hash or a secret.
import { ArbiterDeclined, ArbiterInvalid, callArbiter, WishBanned, wishIsBanned, type ArbiterClient } from '@owd/engine/arbiter';
import { BannedListError, compileBanned } from '@owd/engine/banned';
import { secondsFor, seedFor, RENDER_MODEL } from '@owd/engine/chain';
import { arbiterRequest } from '@owd/engine/request';
import { imageToVideoBody, RequestError, videoCredits } from '@owd/engine/runway';
import { ArbiterOut, Wish, type World } from '@owd/engine/schema';
import type { D1Like } from './d1';
import {
  capsFromEnv, claimPoll, dbFrom, getRow, getRowFor, insertReading, LANES, laneTerminal, latestRowFor, moveStatus, refundCredits, refundReading,
  refundReadingRow, reserveCredits, reserveReading, rowsWithStatus, takenRows, updateRow, usage, utcDay, utcMonth,
  type Caps, type Lane, type LaneState, type Patch, type VisitorRow,
} from './db';
import type { RoomEnv, Viewer } from './gate';
import { acceptableJson, readBody } from './origin';
import { RunwayCallError, type RoomRunway } from './runway';
import { isR2, startFrame, storeClip, type FixedLength, type R2Like } from './store';
import { ledger, roomClipUrl, roomWorld, ROOM_KEY_PREFIX, ROOM_START, standingGrants, laneBranch, visitorFromRow, type RoomWorld } from './world';

// ---- Messages -------------------------------------------------------------------------------------------------

/** The lines the page shows, by code. D4 renders `message` as it comes. */
export const MESSAGES = {
  unauthorised: 'This room is for invitees.',
  closed: 'The room is closed for now.',
  bad_request: 'That request could not be read.',
  wish_length: 'Write a wish of 1 to 400 characters.',
  field_length: 'Who pays and for how long take up to 120 characters each.',
  banned: "That wish can't be made here.",
  room_day: 'The room has heard all the wishes it can today. Come back tomorrow.',
  declined: "The witness would not read this wish. It counts as one of today's wishes.",
  unclear: "The witness could not give this wish a clear reading. It counts as one of today's wishes.",
  cut_off: "The witness was cut off before the reading was done. It counts as one of today's wishes.",
  unreachable: 'The witness could not be reached. This try did not count against your day.',
  not_found: 'There is no such reading.',
  taken: 'This reading has already been taken.',
  left: 'This reading was left, so it can no longer be taken.',
  gone: 'This reading can no longer be taken.',
  stale: "Another visitor's wish landed first, so this reading no longer fits the world. It doesn't count against your day.",
  budget_day: "The room has spent today's budget. Come back tomorrow.",
  budget_month: "The room has spent this month's budget. Come back next month.",
  budget_day_refunded: "The room spent today's budget before this reading could be taken. It doesn't count against your day.",
  budget_month_refunded: "The room spent this month's budget before this reading could be taken. It doesn't count against your day.",
} as const;
export type ErrorCode = keyof typeof MESSAGES | 'visitor_day';

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** The visitor's own day, worded for their cap: "today's two wishes" at the default, "today's wish" at 1 (staging). */
export function visitorDayLine(cap: number): string {
  const wishes = cap === 1 ? "today's wish" : `today's ${WORDS[cap] ?? cap} wishes`;
  return `You have made ${wishes}. Come back tomorrow.`;
}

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

/** The room is open only when the switch says "1" and everything the paid path needs is there: the banned list, both
 *  keys, D1 and R2. Anything missing closes it with the same 503, and the log names which part (never a value). */
function openRoom(d: WishDeps): Open | null {
  if (d.env.OWD_ROOM_OPEN !== '1') return null;
  const db = dbOf(d.env);
  const media = isR2(d.env.MEDIA) ? d.env.MEDIA : null;
  const list = bannedFrom(d.env);
  const arbiter = d.arbiter(d.env);
  const runway = d.runway(d.env);
  const missing = [!db && 'DB', !media && 'MEDIA', !list && 'OWD_BANNED', !arbiter && 'ANTHROPIC_API_KEY', !runway && 'RUNWAYML_API_SECRET'].filter(Boolean);
  if (missing.length || !db || !media || !list || !arbiter || !runway) {
    for (const part of missing) warnOnce(`missing ${part}`);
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

const ID = /^v\d{3,9}$/;
/** Which cap a take of 60 credits would pass, or null if it fits today and this month. */
const overBudget = (caps: Caps, u: { creditsDay: number; creditsMonth: number }): 'budget_day' | 'budget_month' | null =>
  u.creditsDay + TAKE_CREDITS > caps.creditsDay ? 'budget_day' : u.creditsMonth + TAKE_CREDITS > caps.creditsMonth ? 'budget_month' : null;
const leftToday = async (db: D1Like, caps: Caps, hash: string, now: number): Promise<number> =>
  Math.max(0, caps.readingsVisitor - (await usage(db, hash, utcDay(now), utcMonth(now))).visitorReadings);

/** The lane as the rows stand now: the world, and the head seq it was built from. Both come from one read, so the
 *  freshness a reading records is exactly the lane the arbiter was shown. */
async function snapshot(db: D1Like, world: World): Promise<{ rw: RoomWorld; headSeq: number }> {
  const rows = await takenRows(db);
  return { rw: roomWorld(world, rows.map(visitorFromRow)), headSeq: rows.at(-1)?.seq ?? 0 };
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
  // Checked on the cleaned wish (what the arbiter would see), so a zero-width character cannot split a banned word.
  // Nothing is reserved and nothing is called.
  if (wishIsBanned(wish, room.banned)) return fail(422, 'banned');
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
    ok: true, id, reading: out.reading, paid_by: out.fields.paid_by, term: out.fields.term, verdict: out.verdict,
    // A fork leaves from the lane's head and stops the grant it contradicts.
    ...(fork ? { forks_from: rw.visitors.at(-1)?.id ?? ROOM_START, contradicts: out.contradicts } : {}),
    left: await leftToday(db, caps, viewer.emailHash, now),
  });
}

// ---- POST /api/take -------------------------------------------------------------------------------------------

const laneCols = (lane: Lane) =>
  ({ task: `${lane}_task_id`, status: `${lane}_status`, clip: `${lane}_clip_key` }) as const;
const laneState = (row: VisitorRow, lane: Lane): LaneState | null => row[`${lane}_status`];

/** The lanes' states as the page sees them, with a clip URL once it is in R2. No task id. */
function lanesView(row: VisitorRow): Record<Lane, { status: LaneState | null; url?: string }> {
  const one = (lane: Lane) => {
    const status = laneState(row, lane);
    const key = row[`${lane}_clip_key`];
    return status === 'succeeded' && key ? { status, url: roomClipUrl(key) } : { status };
  };
  return { wished: one('wished'), billed: one('billed') };
}

const notTakeable = (row: VisitorRow): Response =>
  row.status === 'left' ? fail(409, 'left') : row.status === 'failed' ? fail(409, 'gone') : fail(409, 'taken');

export async function postTake(request: Request, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const room = openRoom(d);
  if (!room) return fail(503, 'closed');
  const body = await jsonBody(request);
  if (!body || typeof body.id !== 'string' || !ID.test(body.id)) return fail(400, 'bad_request');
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
  // The reading checked the budget, so a take that finds it gone lost a race with other takes: the row ends failed and
  // the reading is given back.
  const refuseForBudget = async (which: 'budget_day' | 'budget_month') => {
    await moveStatus(db, row.id, 'failed', {}, owner);
    await refundReadingRow(db, row.id, now);
    return fail(429, `${which}_refunded` as const, { left: await leftToday(db, caps, viewer.emailHash, now) });
  };

  // A read-only look at the budget first, so a take that can't be paid for never enters the world even briefly.
  const early = overBudget(caps, await usage(db, '', day, month));
  if (early) return refuseForBudget(early);
  const taken = await moveStatus(db, row.id, 'taken', { witnessed_at: new Date(now).toISOString() }, owner);
  if (!taken.moved) {
    if (taken.reason === 'stale') {
      await moveStatus(db, row.id, 'left', {}, owner);
      await refundReadingRow(db, row.id, now);
      return fail(409, 'stale', { left: await leftToday(db, caps, viewer.emailHash, now) });
    }
    if (taken.reason === 'status') {
      const again = await getRowFor(db, row.id, viewer.emailHash);
      return again ? notTakeable(again) : fail(404, 'not_found');
    }
    return fail(404, 'not_found');
  }
  const paid = await reserveCredits(db, caps, day, month, TAKE_CREDITS, { id: row.id, ...LANE_CREDITS });
  if (!paid.ok) {
    // The budget went between the look and the take: the wish leaves the world again.
    if (paid.reason === 'row') {
      await moveStatus(db, row.id, 'failed', {}, owner);
      return fail(409, 'gone');
    }
    return refuseForBudget(paid.reason === 'month' ? 'budget_month' : 'budget_day');
  }

  // Two creates, side by side, never retried. A create that made no task gives that lane's credits back.
  const seed = seedFor(row.id, 0);
  const prompts: Record<Lane, string> = { wished: out.grant.prompt, billed: out.price.prompt };
  await Promise.all(
    LANES.map(async (lane) => {
      const cols = laneCols(lane);
      const failLane = async (refund: boolean) => {
        if (refund) await refundCredits(db, row.id, lane, now);
        await updateRow(db, row.id, { [cols.status]: 'failed' } as Patch);
      };
      let reqBody;
      try {
        reqBody = imageToVideoBody({ model: RENDER_MODEL, promptImage: frame.dataUri, promptText: prompts[lane], duration: secondsFor('probe', lane), seed });
      } catch (err) {
        if (!(err instanceof RequestError)) throw err;
        warn(`${lane} request`, err);
        return failLane(true);
      }
      try {
        const task = await room.runway.create(reqBody);
        await updateRow(db, row.id, { [cols.task]: task.id, [cols.status]: 'pending' } as Patch);
      } catch (err) {
        warn(`${lane} create`, err);
        return failLane(err instanceof RunwayCallError && err.refused);
      }
    }),
  );
  await moveStatus(db, row.id, 'rendering', {}, owner);
  const after = await settle(db, row.id);
  return json(200, { ok: true, id: row.id, status: after?.status ?? 'rendering', lanes: after ? lanesView(after) : undefined });
}

// ---- POST /api/leave ------------------------------------------------------------------------------------------

/** The visitor leaves their reading: `read` becomes `left`. No refund: under Gate W a reading counts whether or not it
 *  is taken. It needs no open room (it spends nothing), only the visitor's own row. */
export async function postLeave(request: Request, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const db = dbOf(d.env);
  if (!db) return fail(503, 'closed');
  const body = await jsonBody(request);
  if (!body || typeof body.id !== 'string' || !ID.test(body.id)) return fail(400, 'bad_request');
  const moved = await moveStatus(db, body.id, 'left', {}, { emailHash: viewer.emailHash });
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
    const moved = await moveStatus(db, id, 'done');
    return moved.moved ? moved.row : await getRow(db, id);
  }
  return row;
}

// ---- GET /api/task/:id ----------------------------------------------------------------------------------------

const RUNNING: Record<string, LaneState> = { PENDING: 'pending', THROTTLED: 'pending', RUNNING: 'running' };

/** One poll of one lane at Runway. Every failure here leaves the lane as it was, so the next poll tries again, except
 *  a task that FAILED or was CANCELLED (the lane fails and keeps its credits) and a clip over the size cap. */
async function pollLane(row: VisitorRow, lane: Lane, runway: RoomRunway, media: R2Like, db: D1Like, d: WishDeps): Promise<void> {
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
  // The key is made once and stored before the upload, so a retried poll writes the same object.
  let key = row[`${lane}_clip_key`];
  if (!key) {
    key = `${ROOM_KEY_PREFIX}${row.id}-${lane}-${d.randomHex()}.mp4`;
    await updateRow(db, row.id, { [cols.clip]: key } as Patch);
  }
  let stored;
  try {
    stored = await storeClip(media, key, task.output, d.fetch, d.fixedLength);
  } catch (err) {
    warn(`${lane} store`, err);
    return;
  }
  if (stored === 'stored') await updateRow(db, row.id, { [cols.status]: 'succeeded' } as Patch);
  else if (stored === 'too-large') await updateRow(db, row.id, { [cols.status]: 'failed' } as Patch);
}

export async function getTask(id: string, viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const db = dbOf(d.env);
  if (!db) return fail(503, 'closed');
  if (!ID.test(id)) return fail(404, 'not_found');
  let row = await getRowFor(db, id, viewer.emailHash);
  if (!row) return fail(404, 'not_found');
  row = (await advance(db, row, d)) ?? row;
  return json(200, { ok: true, id: row.id, status: row.status, lanes: lanesView(row), ...(row.status === 'rendering' ? { retry_ms: POLL_GAP_MS } : {}) });
}

/** One claimPoll-gated poll of a rendering row: each lane retrieved and, once done, stored; then done if both lanes
 *  are terminal. Drafts already paid for finish even with the switch off: polling spends nothing. */
async function advance(db: D1Like, row: VisitorRow, d: WishDeps): Promise<VisitorRow | null> {
  const runway = d.runway(d.env);
  const media = isR2(d.env.MEDIA) ? d.env.MEDIA : null;
  if (row.status !== 'rendering' || !runway || !media || !(await claimPoll(db, row.id, d.now(), POLL_GAP_MS))) return row;
  await Promise.all(LANES.map((lane) => pollLane(row, lane, runway, media, db, d)));
  return settle(db, row.id);
}

/** A take whose request died after the row went `taken`: lanes that got a task go on rendering, lanes that did not
 *  are failed, and the credits stay counted (a witnessed wish stays in the world, and the spend guard over-counts). The
 *  move is guarded by status, so a take still in flight is never overtaken. */
async function sweep(db: D1Like, row: VisitorRow): Promise<void> {
  const patch: Patch = {};
  for (const lane of LANES) {
    const cols = laneCols(lane);
    if (!row[`${lane}_task_id`]) Object.assign(patch, { [cols.status]: 'failed' });
    else if (laneState(row, lane) === null) Object.assign(patch, { [cols.status]: 'pending' });
  }
  if ((await moveStatus(db, row.id, 'rendering', patch)).moved) await settle(db, row.id);
}

export interface PassResult { swept: string[]; advanced: string[] }

/** The room pass, run after a page's response (and by the cron): sweeps stuck takes, then advances up to PASS_ROWS
 *  rendering rows, whoever's they are, least recently polled first. Every step is guarded in D1, so passes that overlap
 *  (two page loads, the cron) cannot double a poll or a move. */
export async function roomPass(d: WishDeps): Promise<PassResult> {
  const db = dbOf(d.env);
  const out: PassResult = { swept: [], advanced: [] };
  if (!db) return out;
  const now = d.now();
  for (const row of await rowsWithStatus(db, ['taken'])) {
    const since = Date.parse(row.witnessed_at ?? '') || row.created_ms;
    if (now - since < SWEEP_AFTER_MS) continue;
    await sweep(db, row);
    out.swept.push(row.id);
  }
  const rendering = (await rowsWithStatus(db, ['rendering'])).sort((a, b) => a.last_polled_ms - b.last_polled_ms || a.seq - b.seq);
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

export async function getRoom(viewer: Viewer | undefined, d: WishDeps): Promise<Response> {
  if (!viewer) return fail(401, 'unauthorised');
  const db = dbOf(d.env);
  if (!db) return fail(503, 'closed');
  const caps = capsFromEnv(d.env);
  const rows = await takenRows(db);
  const rw = roomWorld(d.world, rows.map(visitorFromRow));
  const node = (id: string) => rw.world.nodes.find((n) => n.id === id);
  const shown = rows.filter((r) => r.status === 'done' || r.status === 'promoted');
  const mine = await latestRowFor(db, viewer.emailHash);
  const now = d.now();
  // Anyone's drafts move on after this response, so the page never waits on Runway.
  d.waitUntil?.(roomPass(d).catch((err: unknown) => warn('pass', err)));
  return json(200, {
    ok: true,
    open: openRoom(d) !== null,
    start: ROOM_START,
    lane: laneBranch(rw),
    branches: rw.world.branches.filter((b) => rw.visitors.some((v) => v.branch === b.id && b.id !== 'trunk')).map((b) => ({ id: b.id, from_node: b.from_node })),
    visitors: shown.map((r) => rowView(r, node(r.id)?.branch, node(r.id)?.parent ?? null)),
    rendering: rows.filter((r) => r.status === 'taken' || r.status === 'rendering').length,
    ledger: ledger(rw),
    standing: standingGrants(rw).map((g) => g.id),
    left: await leftToday(db, caps, viewer.emailHash, now),
    per_day: caps.readingsVisitor,
    // The visitor's own unfinished row, so the page can pick up where they were (a reading to take, drafts rendering).
    mine: mine && ['read', 'taken', 'rendering'].includes(mine.status) ? rowView(mine, node(mine.id)?.branch, node(mine.id)?.parent ?? null) : null,
  });
}
