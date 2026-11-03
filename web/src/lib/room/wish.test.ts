import { describe, expect, it, vi } from 'vitest';
import { APIConnectionError } from '@anthropic-ai/sdk';
import { FALLBACK_BETA } from '@owd/engine/arbiter';
import { seedFor } from '@owd/engine/chain';
import { ledger as engineLedger } from '@owd/engine/ledger';
import { RATIO } from '@owd/engine/runway';
import { world as canonical } from '../world';
import { getRow, insertReading, moveStatus, reserveCredits, DEFAULT_CAPS, updateRow, usage, type VisitorRow } from './db';
import type { D1Like, D1Stmt } from './d1';
import type { RoomEnv } from './gate';
import { RunwayCallError } from './runway';
import { START_FRAME_KEY } from './store';
import { A, B, CLIP_BYTES, finish, harness, JPEG, NOW, outFor, post, read, SECRETS, textResponse, wishText, type Harness } from './testing/fakes';
import { advanceOwn, getRoom, getTask, MESSAGES, PASS_ROWS, RENDER_DEADLINE_MS, roomData, postLeave, postReading, postTake, roomPass, SWEEP_AFTER_MS, TAKE_CREDITS, visitorDayLine, type WishDeps } from './wish';

const DAY = '2026-11-03';
const MONTH = '2026-11';
const wish = (text: string, extra: Record<string, unknown> = {}) => ({ text, ...extra });

const reading = (h: Harness, body: unknown, v = A, d: WishDeps = h.d) => read(h, postReading(post('/api/reading', body), v, d));
const take = (h: Harness, id: string, v = A, d: WishDeps = h.d) => read(h, postTake(post('/api/take', { id }), v, d));
const task = (h: Harness, id: string, v = A) => read(h, getTask(id, v, h.d));
const room = (h: Harness, v = A) => read(h, getRoom(v, h.d));
const leave = (h: Harness, id: string, v = A) => read(h, postLeave(post('/api/leave', { id }), v, h.d));
/** Gives the harness a waitUntil and returns what it was handed, to await. */
function collect(h: Harness): Promise<unknown>[] {
  const pending: Promise<unknown>[] = [];
  h.d.waitUntil = (p) => pending.push(p);
  return pending;
}
const spent = (h: Harness, hash = A.emailHash) => usage(h.db, hash, DAY, MONTH);
/** The error body the page shows for a code. */
const refusal = (error: keyof typeof MESSAGES) => ({ ok: false, error, message: MESSAGES[error] });

describe('the happy path: a reading, a take, two drafts, two clips', () => {
  it('ends with both clips in R2, the row done and the lane ledger moved', async () => {
    const h = harness();
    const r = await reading(h, wish('Let snow fall on the yard.'));
    expect(r).toEqual({
      status: 200,
      body: { ok: true, id: 'v001', wish: 'Let snow fall on the yard.', reading: 'The witness reads: Let snow fall on the yard.', paid_by: 'nearest', term: 'forever', verdict: 'accrete', after: 'n010', left: 1 },
    });
    // The arbiter saw n010's frame, the lane's grants and totals, through the engine's request.
    const params = h.arbiter.calls[0]!;
    expect(params.betas).toEqual([FALLBACK_BETA]);
    expect((params.system as { text: string }[])[0]?.text.startsWith('The laws (test).')).toBe(true);
    const content = params.messages[0]!.content as { type: string; source?: { data: string; media_type: string }; text?: string }[];
    expect(content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg', data: Buffer.from(JPEG).toString('base64') } });
    expect(content[1]?.text).toContain("the last frame of n010's billed clip");
    expect(content[1]?.text).toContain(`Ledger: wishes ${engineLedger(canonical, 'trunk').wishes},`);

    const t = await take(h, 'v001');
    expect(t).toEqual({ status: 200, body: { ok: true, id: 'v001', status: 'rendering', lanes: { wished: { status: 'pending' }, billed: { status: 'pending' } } } });
    expect(h.runway.creates).toHaveLength(2);
    const [wished, billed] = [...h.runway.creates].sort((a, b) => a.duration - b.duration);
    const dataUri = `data:image/jpeg;base64,${Buffer.from(JPEG).toString('base64')}`;
    const out = outFor('Let snow fall on the yard.');
    expect(wished).toEqual({ model: 'gen4.5', promptImage: dataUri, promptText: out.grant.prompt, ratio: RATIO, duration: 2, seed: seedFor('v001', 0) });
    expect(billed).toEqual({ model: 'gen4.5', promptImage: dataUri, promptText: out.price.prompt, ratio: RATIO, duration: 3, seed: seedFor('v001', 0) });
    expect((await spent(h)).creditsDay).toBe(60);
    expect((await getRow(h.db, 'v001'))?.witnessed_at).toBe(new Date(NOW).toISOString());

    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    const p = await task(h, 'v001');
    expect(p.status).toBe(200);
    expect(p.body.status).toBe('done');
    const lanes = p.body.lanes as Record<string, { status: string; url: string }>;
    expect(lanes.wished.status).toBe('succeeded');
    expect(lanes.wished.url).toMatch(/^https:\/\/media\.studionephele\.com\/onewishdubplate\/room\/v001-wished-[0-9a-f]{32}\.mp4$/);
    expect(lanes.billed.url).toMatch(/^https:\/\/media\.studionephele\.com\/onewishdubplate\/room\/v001-billed-[0-9a-f]{32}\.mp4$/);
    for (const lane of ['wished', 'billed']) {
      const key = lanes[lane]!.url.replace('https://media.studionephele.com/', '');
      expect(h.r2.objects.get(key)).toEqual({ bytes: CLIP_BYTES, contentType: 'video/mp4', cacheControl: 'public, max-age=3600' });
    }

    const before = engineLedger(canonical, 'trunk');
    const rm = await room(h);
    expect(rm.body).toMatchObject({
      ok: true, open: true, start: 'n010', lane: 'trunk', rendering: 0, left: 1, per_day: 2,
      ledger: { wishes: before.wishes + 1, standing: before.standing + 1, credits: before.credits + 60 },
    });
    expect((rm.body.ledger as { charge_wishes: number }).charge_wishes).toBeGreaterThan(before.charge_wishes);
    expect(rm.body.visitors).toEqual([
      {
        id: 'v001', by: 'a visitor', status: 'done', wish: { text: 'Let snow fall on the yard.', paid_by: null, term: null },
        reading: out.reading, fields: out.fields, verdict: 'accrete', contradicts: null, debt: 'standing', grant: out.grant.text, price: out.price.text,
        branch: 'trunk', parent: 'n010', lanes: { wished: lanes.wished, billed: lanes.billed }, promoted_as: null,
      },
    ]);
  });

  it('stores what the room needs and no more: the reading spent, tokens counted, the lane head taken before the call', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall on the yard.', { paid_by: '  the trains ', term: '' }));
    const row = await getRow(h.db, 'v001');
    expect(row).toMatchObject({ status: 'read', lane_head_seq: 0, branch: 'trunk', claude_in: 900, claude_out: 700, reading_day: DAY });
    expect(JSON.parse(row!.wish_json)).toEqual({ text: 'Let snow fall on the yard.', paid_by: 'the trains', term: null });
    expect((await spent(h)).visitorReadings).toBe(1);
  });
});

describe('POST /api/reading refusals', () => {
  it('needs a viewer', async () => {
    const h = harness();
    expect(await reading(h, wish('x'), null as never)).toEqual({ status: 401, body: refusal('unauthorised') });
  });

  it.each([
    ['the switch off', { OWD_ROOM_OPEN: '0' }],
    ['the switch unset', { OWD_ROOM_OPEN: undefined }],
    ['the switch anything but "1"', { OWD_ROOM_OPEN: 'true' }],
    ['no banned list', { OWD_BANNED: undefined }],
    ['an empty banned list', { OWD_BANNED: '' }],
    ['a banned list of comments only', { OWD_BANNED: '# nothing\n\n' }],
    ['a banned list that does not compile', { OWD_BANNED: '(\n' }],
    ['no Anthropic key', { ANTHROPIC_API_KEY: undefined }],
    ['no Runway key', { RUNWAYML_API_SECRET: '' }],
    ['no R2 binding', { MEDIA: undefined }],
    ['no D1 binding', { DB: undefined }],
    ['no clip prefix', { OWD_ROOM_PREFIX: undefined }],
    ['a clip prefix that is not a stage\'s', { OWD_ROOM_PREFIX: 'onewishdubplate/v1/' }],
  ])('is closed (503) with %s, and calls and reserves nothing', async (_n, over) => {
    const closed = harness(over as never);
    expect(await reading(closed, wish('Let snow fall.'))).toEqual({ status: 503, body: refusal('closed') });
    expect(closed.arbiter.calls).toHaveLength(0);
    if (over && !('DB' in over)) expect((await usage(closed.db, A.emailHash, DAY, MONTH)).allReadings).toBe(0);
  });

  it('is closed when the start frame is missing or is not a JPEG, and reserves nothing', async () => {
    for (const bytes of [null, new Uint8Array([0x89, 0x50, 0x4e, 0x47])]) {
      const h = harness();
      if (bytes) h.r2.objects.set(START_FRAME_KEY, { bytes });
      else h.r2.objects.delete(START_FRAME_KEY);
      expect(await reading(h, wish('Let snow fall.'))).toEqual({ status: 503, body: refusal('closed') });
      expect((await spent(h)).allReadings).toBe(0);
      expect(h.arbiter.calls).toHaveLength(0);
    }
  });

  it.each([
    ['not JSON', '{nope', {}],
    ['an array', '[1]', {}],
    ['no text', { paid_by: 'x' }, {}],
    ['a number for text', { text: 5 }, {}],
    ['a number for paid_by', { text: 'x', paid_by: 5 }, {}],
    ['a form post', 'text=x', { 'content-type': 'application/x-www-form-urlencoded' }],
    ['a body over 4 KiB', { text: 'x'.repeat(5000) }, {}],
  ])('answers %s with 400', async (_n, body, headers) => {
    const h = harness();
    const r = await read(h, postReading(post('/api/reading', body, headers), A, h.d));
    expect(r).toEqual({ status: 400, body: refusal('bad_request') });
    expect(h.arbiter.calls).toHaveLength(0);
  });

  it.each([
    ['empty', wish(''), 'wish_length'],
    ['only spaces', wish('   \n\t '), 'wish_length'],
    ['only control characters', wish('​\u0007'), 'wish_length'],
    ['401 characters', wish('x'.repeat(401)), 'wish_length'],
    ['501 characters', wish('x'.repeat(501)), 'wish_length'],
    ['a payer of 121 characters', wish('x', { paid_by: 'p'.repeat(121) }), 'field_length'],
    ['a term of 600 characters', wish('x', { term: 't'.repeat(600) }), 'field_length'],
  ] as const)('refuses a wish that is %s', async (_n, body, code) => {
    const h = harness();
    expect(await reading(h, body)).toEqual({ status: 400, body: refusal(code) });
    expect((await spent(h)).allReadings).toBe(0);
  });

  it('takes 400 characters and fields of 120', async () => {
    const h = harness();
    expect((await reading(h, wish(`snow ${'x'.repeat(395)}`, { paid_by: 'p'.repeat(120), term: 't'.repeat(120) }))).status).toBe(200);
  });

  it.each([
    ['in the text', wish('Let the forbiddenword fall.')],
    ['in the payer', wish('Let snow fall.', { paid_by: 'the NOPEWORD' })],
    ['in the term', wish('Let snow fall.', { term: 'until forbiddenword' })],
    ['split by a zero-width space', wish('Let the forbidden​word fall.')],
    ['split by the Hangul filler', wish('Let the forbidden\u3164word fall.')],
    ['in fullwidth letters', wish('Let the \uFF46\uFF4F\uFF52\uFF42\uFF49\uFF44\uFF44\uFF45\uFF4E\uFF57\uFF4F\uFF52\uFF44 fall.')],
    ['with diacritics', wish('Let the forb\u00EDddenwo\u0301rd fall.')],
  ])('refuses a banned word %s with 422, never echoing it, calling nothing and reserving nothing', async (_n, body) => {
    const h = harness();
    const r = await reading(h, body);
    expect(r).toEqual({ status: 422, body: refusal('banned') });
    expect(JSON.stringify(r.body).toLowerCase()).not.toMatch(/forbiddenword|nopeword/);
    expect(h.arbiter.calls).toHaveLength(0);
    expect(await spent(h)).toEqual({ visitorReadings: 0, allReadings: 0, creditsDay: 0, creditsMonth: 0, callsDay: 0 });
  });

  it('refuses a word that mixes Latin with Cyrillic or Greek with 422, calling nothing and reserving nothing', async () => {
    for (const body of [wish('Let the f\u043Erbiddenword fall.'), wish('Let snow fall.', { term: 'until t\u03BFmorrow' })]) {
      const h = harness();
      expect(await reading(h, body)).toEqual({ status: 422, body: refusal('mixed_script') });
      expect(h.arbiter.calls).toHaveLength(0);
      expect((await spent(h)).allReadings).toBe(0);
    }
    // Words of one script each are a wish like any other.
    expect((await reading(harness(), wish('Let snow fall on Москва.'))).status).toBe(200);
  });

  it('stores and shows the wish without the hidden characters it came with', async () => {
    const h = harness();
    await reading(h, wish('Let\u2060 snow\u00AD fall.\uFEFF', { paid_by: 'the\u{E0041} trains' }));
    expect(JSON.parse((await getRow(h.db, 'v001'))!.wish_json)).toEqual({ text: 'Let snow fall.', paid_by: 'the trains', term: null });
  });

  it("refuses a visitor's third reading of the day with their line, and words a cap of 1", async () => {
    const h = harness();
    expect((await reading(h, wish('Let snow fall.'))).body.left).toBe(1);
    expect((await reading(h, wish('Let rain fall.'))).body.left).toBe(0);
    const third = await reading(h, wish('Let hail fall.'));
    expect(third).toEqual({ status: 429, body: { ok: false, error: 'visitor_day', message: "You have made today's two wishes. Come back tomorrow.", left: 0 } });
    expect(h.arbiter.calls).toHaveLength(2);
    expect(visitorDayLine(1)).toBe("You have made today's wish. Come back tomorrow.");
    const one = harness({ OWD_CAP_READINGS_VISITOR: '1' });
    await reading(one, wish('Let snow fall.'));
    expect((await reading(one, wish('Let rain fall.'))).body.message).toBe("You have made today's wish. Come back tomorrow.");
  });

  it("refuses a reading the room could not pay to take (the day's or the month's budget), reserving and calling nothing", async () => {
    for (const [over, code] of [[{ OWD_CAP_CREDITS_DAY: String(TAKE_CREDITS - 1) }, 'budget_day'], [{ OWD_CAP_CREDITS_MONTH: '59' }, 'budget_month']] as const) {
      const h = harness(over);
      expect(await reading(h, wish('Let snow fall.'))).toEqual({ status: 429, body: refusal(code) });
      expect(await spent(h)).toEqual({ visitorReadings: 0, allReadings: 0, creditsDay: 0, creditsMonth: 0, callsDay: 0 });
      expect(h.arbiter.calls).toHaveLength(0);
    }
    // Exactly enough for one take: the reading is made.
    expect((await reading(harness({ OWD_CAP_CREDITS_DAY: String(TAKE_CREDITS) }), wish('Let snow fall.'))).status).toBe(200);
  });

  it("refuses with the room's line once the room's day is spent", async () => {
    const h = harness({ OWD_CAP_READINGS_ALL: '1' });
    await reading(h, wish('Let snow fall.'));
    expect(await reading(h, wish('Let rain fall.'), B)).toEqual({ status: 429, body: refusal('room_day') });
  });

  it("stops at the room's arbiter calls for the day, even when the readings were given back", async () => {
    const h = harness({ OWD_CAP_CALLS_DAY: '1' });
    h.arbiter.script.push(new APIConnectionError({ message: 'down' }));
    expect((await reading(h, wish('Let snow fall.'))).status).toBe(503);
    expect((await spent(h)).visitorReadings).toBe(0);
    expect(await reading(h, wish('Let rain fall.'), B)).toEqual({ status: 429, body: refusal('room_day') });
    expect(h.arbiter.calls).toHaveLength(1);
  });

  it('a new UTC day gives the visitor their readings back', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await reading(h, wish('Let rain fall.'));
    h.clock.now = Date.UTC(2026, 10, 4, 0, 0, 1);
    expect((await reading(h, wish('Let hail fall.'))).status).toBe(200);
  });

  it('keeps a declined reading spent', async () => {
    const h = harness();
    h.arbiter.script.push({ ...textResponse({}), stop_reason: 'refusal', stop_details: { category: 'x', explanation: 'EXPLANATION-MARKER' } });
    const r = await reading(h, wish('Let snow fall.'));
    expect(r).toEqual({ status: 422, body: { ...refusal('declined'), left: 1 } });
    expect(JSON.stringify(r.body)).not.toContain('EXPLANATION-MARKER');
    expect((await spent(h)).visitorReadings).toBe(1);
    expect(await getRow(h.db, 'v001')).toBeNull();
  });

  it('keeps an invalid reading spent, after one re-call', async () => {
    const h = harness();
    const bad = textResponse(outFor('Let snow fall.', { price: { ...outFor('x').price, taken_from: 'words nobody wrote' } }));
    h.arbiter.script.push(bad, bad);
    const r = await reading(h, wish('Let snow fall.'));
    expect(r).toEqual({ status: 502, body: { ...refusal('unclear'), left: 1 } });
    expect(h.arbiter.calls).toHaveLength(2);
    expect((await spent(h)).visitorReadings).toBe(1);
  });

  it('gives the reading back when Anthropic never answered', async () => {
    for (const err of [new APIConnectionError({ message: 'down' }), new TypeError('fetch failed')]) {
      const h = harness();
      h.arbiter.script.push(err);
      const r = await reading(h, wish('Let snow fall.'));
      expect(r).toEqual({ status: 503, body: { ...refusal('unreachable'), left: 2 } });
      expect(await spent(h)).toMatchObject({ visitorReadings: 0, allReadings: 0 });
    }
  });

  it('keeps it spent when an answer came and the re-call failed on the network', async () => {
    const h = harness();
    const bad = textResponse(outFor('Let snow fall.', { price: { ...outFor('x').price, taken_from: 'words nobody wrote' } }));
    h.arbiter.script.push(bad, new APIConnectionError({ message: 'down' }));
    expect(await reading(h, wish('Let snow fall.'))).toEqual({ status: 502, body: { ...refusal('cut_off'), left: 1 } });
  });

  it('reports a fork, where it leaves from and the grant it stops', async () => {
    const h = harness();
    h.arbiter.script.push((p) => textResponse(outFor(wishText(p), { verdict: 'fork', contradicts: 'n010' })));
    const r = await reading(h, wish('Let the yard be dry.'));
    expect(r.body).toMatchObject({ ok: true, verdict: 'fork', forks_from: 'n010', contradicts: 'n010' });
  });
});

describe('POST /api/take', () => {
  it('needs a viewer, the switch and a well-formed id', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect(await take(h, 'v001', null as never)).toEqual({ status: 401, body: refusal('unauthorised') });
    const closed = { ...h.d, env: { ...h.env, OWD_ROOM_OPEN: '0' } };
    expect(await take(h, 'v001', A, closed)).toEqual({ status: 503, body: refusal('closed') });
    const noList = { ...h.d, env: { ...h.env, OWD_BANNED: '' } };
    expect(await take(h, 'v001', A, noList)).toEqual({ status: 503, body: refusal('closed') });
    for (const id of ['1', 'v1', "v001' OR 1=1", 'n010']) expect((await take(h, id)).status).toBe(400);
    expect((await getRow(h.db, 'v001'))?.status).toBe('read');
    expect(h.runway.creates).toHaveLength(0);
  });

  it("answers 404 for another visitor's row and for one that does not exist, alike", async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect(await take(h, 'v001', B)).toEqual({ status: 404, body: refusal('not_found') });
    expect(await take(h, 'v002')).toEqual({ status: 404, body: refusal('not_found') });
    expect(await task(h, 'v001', B)).toEqual({ status: 404, body: refusal('not_found') });
    expect((await getRow(h.db, 'v001'))?.status).toBe('read');
  });

  it('refuses a second take of the same row, and two at once give one take', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect((await take(h, 'v001')).status).toBe(200);
    expect(await take(h, 'v001')).toEqual({ status: 409, body: refusal('taken') });
    expect(h.runway.creates).toHaveLength(2);

    const g = harness();
    await reading(g, wish('Let snow fall.'));
    const both = await Promise.all([take(g, 'v001'), take(g, 'v001')]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(g.runway.creates).toHaveLength(2);
    expect((await usage(g.db, '', DAY, MONTH)).creditsDay).toBe(60);
  });

  it('refuses a stale take with 409, leaves the row and gives the reading back', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await reading(h, wish('Let rain fall.'), B);
    expect((await take(h, 'v001')).status).toBe(200);
    expect((await spent(h, B.emailHash)).visitorReadings).toBe(1);
    expect(await take(h, 'v002', B)).toEqual({ status: 409, body: { ...refusal('stale'), left: 2 } });
    expect((await getRow(h.db, 'v002'))?.status).toBe('left');
    expect((await spent(h, B.emailHash)).visitorReadings).toBe(0);
    expect(await take(h, 'v002', B)).toEqual({ status: 409, body: refusal('left') });
    expect(h.runway.creates).toHaveLength(2);
  });

  it("refuses the take of a reading made while someone else's take landed during its arbiter call", async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    // B's arbiter is still thinking when A takes v001.
    h.arbiter.script.push(async (p) => {
      expect((await take(h, 'v001')).status).toBe(200);
      return textResponse(outFor(wishText(p)));
    });
    const r = await reading(h, wish('Let rain fall.'), B);
    expect(r.body).toMatchObject({ ok: true, id: 'v002' });
    // The arbiter was shown the lane before A's wish, so B's reading recorded that head.
    expect((await getRow(h.db, 'v002'))?.lane_head_seq).toBe(0);
    expect(await take(h, 'v002', B)).toEqual({ status: 409, body: { ...refusal('stale'), left: 2 } });
  });

  it('refuses for the budget at the take, after the reading, and gives the reading back', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    // Someone else's take spends the day between this reading and its take.
    h.db.raw.exec(`INSERT INTO quota_global (day, readings, credits) VALUES ('${DAY}', 0, 60) ON CONFLICT (day) DO UPDATE SET credits = 60`);
    expect(await take(h, 'v001')).toEqual({ status: 429, body: { ...refusal('budget_day_refunded'), left: 2 } });
    expect((await getRow(h.db, 'v001'))?.status).toBe('failed');
    expect((await spent(h)).visitorReadings).toBe(0);
    expect(h.runway.creates).toHaveLength(0);
    expect(await take(h, 'v001')).toEqual({ status: 409, body: refusal('gone') });
    const m = harness({ OWD_CAP_CREDITS_MONTH: '60' });
    await reading(m, wish('Let snow fall.'));
    m.db.raw.exec(`INSERT INTO quota_month (month, credits) VALUES ('${MONTH}', 60)`);
    expect(await take(m, 'v001')).toEqual({ status: 429, body: { ...refusal('budget_month_refunded'), left: 2 } });
  });

  it('refuses when the budget goes between the look and the take: the wish leaves the world again, the reading is given back', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    // Someone else's spend lands right after the take moves the row.
    const db = afterTake(h.db, () => h.db.raw.exec(`INSERT INTO quota_global (day, readings, credits) VALUES ('${DAY}', 0, 60) ON CONFLICT (day) DO UPDATE SET credits = 60`));
    const d = { ...h.d, env: { ...h.env, DB: db } };
    expect(await take(h, 'v001', A, d)).toEqual({ status: 429, body: { ...refusal('budget_day_refunded'), left: 2 } });
    expect((await getRow(h.db, 'v001'))?.status).toBe('failed');
    expect((await spent(h)).visitorReadings).toBe(0);
    expect(h.runway.creates).toHaveLength(0);
    expect((await room(h)).body.ledger).toEqual(engineLedger(canonical, 'trunk'));
  });

  it('a D1 error on the refund after the late refusal: the take tries the refund again before it answers', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    const spend = afterTake(h.db, () => h.db.raw.exec(`INSERT INTO quota_global (day, readings, credits) VALUES ('${DAY}', 0, 60) ON CONFLICT (day) DO UPDATE SET credits = 60`));
    // The first refund batch (the late refusal's, after the row moved to `failed`) throws; the retry in the catch passes.
    let thrown = 0;
    const db = tapped(spend, { before: (sql) => { if (sql[0]!.startsWith('UPDATE visitor_nodes SET reading_refunded_ms') && thrown++ === 0) throw new Error('D1_ERROR'); } });
    expect(await take(h, 'v001', A, { ...h.d, env: { ...h.env, DB: db } })).toEqual({ status: 409, body: { ...refusal('take_broke'), left: 2 } });
    expect(thrown).toBe(2);
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'failed', credits_day: null });
    expect((await getRow(h.db, 'v001'))?.reading_refunded_ms).toBe(NOW);
    expect((await spent(h)).visitorReadings).toBe(0);
    expect(h.runway.creates).toHaveLength(0);
  });

  it('a refund that keeps failing still throws, with the row failed and the sweeper left to find it', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    const spend = afterTake(h.db, () => h.db.raw.exec(`INSERT INTO quota_global (day, readings, credits) VALUES ('${DAY}', 0, 60) ON CONFLICT (day) DO UPDATE SET credits = 60`));
    const db = tapped(spend, { before: (sql) => { if (sql[0]!.startsWith('UPDATE visitor_nodes SET reading_refunded_ms')) throw new Error('D1_ERROR'); } });
    await expect(take(h, 'v001', A, { ...h.d, env: { ...h.env, DB: db } })).rejects.toThrow('D1_ERROR');
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'failed', reading_refunded_ms: null });
  });

  it('a second take of one row at the budget edge neither fails the first nor gives its reading back (cap 60)', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    // Take 2 reads the row while it is still `read`; take 1 then runs to the end, so take 2's look at the budget comes
    // after take 1's reservation.
    const late = { ...h.d, env: { ...h.env, DB: tapped(h.db, { after: once((sql: string[]) => OWN_ROW_READ.test(sql[0]!), async () => {
      expect((await take(h, 'v001')).status).toBe(200);
    }) }) } };
    expect(await take(h, 'v001', A, late)).toEqual({ status: 409, body: refusal('taken') });
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'rendering', reading_refunded_ms: null });
    expect(await spent(h)).toMatchObject({ visitorReadings: 1, creditsDay: 60 });
    expect(h.runway.creates).toHaveLength(2);
  });

  it('a double submit with budget to spare gives one take and one honest refusal', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    const late = { ...h.d, env: { ...h.env, DB: tapped(h.db, { after: once((sql: string[]) => OWN_ROW_READ.test(sql[0]!), async () => {
      expect((await take(h, 'v001')).status).toBe(200);
    }) }) } };
    expect(await take(h, 'v001', A, late)).toEqual({ status: 409, body: refusal('taken') });
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'rendering', reading_refunded_ms: null });
    expect(await spent(h)).toMatchObject({ visitorReadings: 1, creditsDay: 60 });
    expect(h.runway.creates).toHaveLength(2);
  });

  it('a stale take whose row another request moved first gives nothing back', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await reading(h, wish('Let rain fall.'), B);
    expect((await take(h, 'v001')).status).toBe(200);
    // B leaves v002 in another tab right after this take finds it stale (moveStatus reads the row to say why), so the
    // move to `left` that follows finds nothing to move.
    const db = tapped(h.db, { after: once((sql: string[]) => sql[0] === 'SELECT * FROM visitor_nodes WHERE id = ?1', async () => {
      await leave(h, 'v002', B);
    }) });
    const r = await take(h, 'v002', B, { ...h.d, env: { ...h.env, DB: db } });
    expect(r).toEqual({ status: 409, body: refusal('left') });
    expect((await spent(h, B.emailHash)).visitorReadings).toBe(1);
  });

  it('a write that throws after the take ends the row, unpaid: failed, the reading given back, nothing created', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    let taken = false;
    const db = tapped(h.db, {
      // The first write after the take is the credits' batch; D1 fails it.
      before: (sql) => {
        if (taken && sql.length > 1 && sql[0]!.startsWith('INSERT INTO quota_month')) {
          taken = false;
          throw new Error('D1_ERROR');
        }
      },
      after: (sql) => {
        if (/^UPDATE visitor_nodes SET status = \?2/.test(sql[0]!) && sql[0]!.includes('witnessed_at')) taken = true;
      },
    });
    expect(await take(h, 'v001', A, { ...h.d, env: { ...h.env, DB: db } })).toEqual({ status: 409, body: { ...refusal('take_broke'), left: 2 } });
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'failed', credits_day: null });
    expect((await getRow(h.db, 'v001'))?.reading_refunded_ms).toBe(NOW);
    expect(await spent(h)).toMatchObject({ visitorReadings: 0, creditsDay: 0 });
    expect(h.runway.creates).toHaveLength(0);
    expect((await room(h)).body.ledger).toEqual(engineLedger(canonical, 'trunk'));
  });

  it('a write that throws after the credits leaves the paid wish in the world, rendering what got a task', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    const db = tapped(h.db, {
      before: (sql) => {
        // The wished lane's task id never gets written.
        if (/^UPDATE visitor_nodes SET wished_task_id/.test(sql[0]!)) throw new Error('D1_ERROR');
      },
    });
    const t = await take(h, 'v001', A, { ...h.d, env: { ...h.env, DB: db } });
    expect(t).toEqual({ status: 200, body: { ok: true, id: 'v001', status: 'rendering', lanes: { wished: { status: 'failed' }, billed: { status: 'pending' } } } });
    expect(await spent(h)).toMatchObject({ visitorReadings: 1, creditsDay: 60 });
    expect(h.runway.creates).toHaveLength(2);
  });

  it('answers a take whose row the sweeper ended under it with a line that says the reading was given back', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    // The take's request stalls past the sweep's 5 minutes between the move and the credits; the sweeper ends the
    // unpaid row and gives its reading back, once.
    const db = tapped(h.db, { after: once((sql: string[]) => /^UPDATE visitor_nodes SET status = \?2/.test(sql[0]!) && sql[0]!.includes('witnessed_at'), async () => {
      expect((await roomPass({ ...h.d, now: () => NOW + SWEEP_AFTER_MS })).swept).toEqual(['v001']);
    }) });
    expect(await take(h, 'v001', A, { ...h.d, env: { ...h.env, DB: db } })).toEqual({ status: 409, body: { ...refusal('gone_refunded'), left: 2 } });
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'failed', credits_day: null });
    expect(await spent(h)).toMatchObject({ visitorReadings: 0, creditsDay: 0 });
    expect(h.runway.creates).toHaveLength(0);
  });

  it("gives back a lane's credits when its create made no task, and keeps them when it may have", async () => {
    const h = harness();
    h.runway.onCreate = (body) => (body.duration === 2 ? new RunwayCallError(400) : { id: 'task-billed-ok' });
    await reading(h, wish('Let snow fall.'));
    const t = await take(h, 'v001');
    expect(t.body).toMatchObject({ status: 'rendering', lanes: { wished: { status: 'failed' }, billed: { status: 'pending' } } });
    expect((await spent(h)).creditsDay).toBe(36);
    expect((await getRow(h.db, 'v001'))?.wished_refunded_ms).toBe(NOW);

    for (const err of [new RunwayCallError(500), new RunwayCallError(null)]) {
      const g = harness();
      g.runway.onCreate = (body) => (body.duration === 2 ? err : { id: 'task-billed-ok' });
      await reading(g, wish('Let snow fall.'));
      expect((await take(g, 'v001')).body).toMatchObject({ lanes: { wished: { status: 'failed' } } });
      expect((await spent(g)).creditsDay).toBe(60);
    }
  });

  it('lands a witnessed wish whose two creates both failed: done, in the world, with nothing to show', async () => {
    const h = harness();
    h.runway.onCreate = () => new RunwayCallError(422);
    await reading(h, wish('Let snow fall.'));
    expect((await take(h, 'v001')).body).toMatchObject({ status: 'done', lanes: { wished: { status: 'failed' }, billed: { status: 'failed' } } });
    expect((await spent(h)).creditsDay).toBe(0);
    const rm = await room(h);
    expect((rm.body.ledger as { wishes: number }).wishes).toBe(engineLedger(canonical, 'trunk').wishes + 1);
    // A later reading is made on top of it.
    await reading(h, wish('Let rain fall.'), B);
    expect((await getRow(h.db, 'v002'))?.lane_head_seq).toBe(1);
  });
});

describe('GET /api/task/:id', () => {
  async function rendering(h: Harness) {
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
  }

  it('polls Runway at most once every 3 s per row, answering from the stored state in between', async () => {
    const h = harness();
    await rendering(h);
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body).toMatchObject({ status: 'rendering', retry_ms: 3000, lanes: { wished: { status: 'pending' } } });
    expect(h.runway.retrieves).toHaveLength(2);
    h.clock.now += 1000;
    finish(h.runway, 'wished', 'RUNNING');
    expect((await task(h, 'v001')).body).toMatchObject({ status: 'rendering', lanes: { wished: { status: 'pending' } } });
    expect(h.runway.retrieves).toHaveLength(2);
    h.clock.now += 2000;
    expect((await task(h, 'v001')).body).toMatchObject({ lanes: { wished: { status: 'running' } } });
    expect(h.runway.retrieves).toHaveLength(4);
  });

  it('marks a later FAILED lane, keeps its credits counted, and still lands the wish in the world', async () => {
    const h = harness();
    await rendering(h);
    finish(h.runway, 'wished', 'FAILED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    const p = await task(h, 'v001');
    expect(p.body).toMatchObject({ status: 'done', lanes: { wished: { status: 'failed' }, billed: { status: 'succeeded' } } });
    expect((p.body.lanes as { wished: object }).wished).not.toHaveProperty('url');
    expect((await spent(h)).creditsDay).toBe(60);
    const rm = await room(h);
    const before = engineLedger(canonical, 'trunk');
    expect(rm.body.ledger).toMatchObject({ wishes: before.wishes + 1, credits: before.credits + 60 });
    expect((rm.body.visitors as unknown[]).length).toBe(1);
    // Never resubmitted.
    h.clock.now += 3000;
    await task(h, 'v001');
    expect(h.runway.creates).toHaveLength(2);
  });

  it('keeps a lane rendering when the download or retrieve fails, and the next poll finishes it with the same key', async () => {
    const h = harness();
    await rendering(h);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    const real = h.d.fetch;
    h.d.fetch = async () => new Response('no', { status: 503 });
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body).toMatchObject({ status: 'rendering' });
    const key = (await getRow(h.db, 'v001'))?.wished_clip_key;
    expect(key).toMatch(/^onewishdubplate\/room\/v001-wished-[0-9a-f]{32}\.mp4$/);
    h.d.fetch = real;
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body).toMatchObject({ status: 'done' });
    expect((await getRow(h.db, 'v001'))?.wished_clip_key).toBe(key);
    expect(h.r2.objects.has(key!)).toBe(true);
  });

  it('finishes paid drafts with the room closed (polling spends nothing)', async () => {
    const h = harness();
    await rendering(h);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.env.OWD_ROOM_OPEN = '0';
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body).toMatchObject({ status: 'done' });
  });

  it('answers a row that is not rendering from its state, without calling Runway', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect((await task(h, 'v001')).body).toEqual({ ok: true, id: 'v001', status: 'read', lanes: { wished: { status: null }, billed: { status: null } } });
    expect(await task(h, 'nope')).toEqual({ status: 404, body: refusal('not_found') });
    expect(h.runway.retrieves).toHaveLength(0);
  });
});

describe('GET /api/room', () => {
  it('shows only done and promoted rows, as "a visitor", with the lane and its forks', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    await task(h, 'v001');
    h.arbiter.script.push((p) => textResponse(outFor(wishText(p), { verdict: 'fork', contradicts: 'v001' })));
    await reading(h, wish('Let the yard be dry.'), B);
    await take(h, 'v002', B);
    const rm = await room(h, B);
    expect(rm.body).toMatchObject({ lane: 'vb1', rendering: 1, branches: [{ id: 'vb1', from_node: 'v001' }], left: 1 });
    expect((rm.body.visitors as { id: string }[]).map((v) => v.id)).toEqual(['v001']);
    expect(rm.body.mine).toMatchObject({ id: 'v002', status: 'rendering', branch: 'vb1', parent: 'v001', verdict: 'fork', contradicts: 'v001' });
    expect(rm.body.standing).not.toContain('v001');
    expect((await room(h, A)).body.mine).toBeNull();
  });

  it('works with the room closed, and says so', async () => {
    const h = harness({ OWD_ROOM_OPEN: '0' });
    expect((await room(h)).body).toMatchObject({ ok: true, open: false, visitors: [], ledger: engineLedger(canonical, 'trunk'), left: 2 });
    expect(await room(h, null as never)).toEqual({ status: 401, body: refusal('unauthorised') });
  });
});

describe('the page\'s read of the room', () => {
  it('works out open from the config alone, building no API client', async () => {
    const h = harness();
    let built = 0;
    const d = { ...h.d, arbiter: (e: RoomEnv) => (built++, h.d.arbiter(e)), runway: (e: RoomEnv) => (built++, h.d.runway(e)) };
    expect((await read(h, getRoom(A, d))).body.open).toBe(true);
    expect((await read(h, getRoom(A, { ...d, env: { ...h.env, OWD_ROOM_OPEN: '0' } }))).body.open).toBe(false);
    expect((await read(h, getRoom(A, { ...d, env: { ...h.env, ANTHROPIC_API_KEY: ' ' } }))).body.open).toBe(false);
    expect(built).toBe(0);
  });

  it("advances the visitor's own rendering row before the one read, and nothing else", async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    await reading(h, wish('Let rain fall.'), B);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    // B's own row is a reading, not rendering: nothing is polled for B.
    await advanceOwn(B, h.d);
    expect(h.runway.retrieves).toEqual([]);
    await advanceOwn(A, h.d);
    expect(h.runway.retrieves).toHaveLength(2);
    const data = (await roomData(A, h.d))!;
    expect(data.latest?.status).toBe('done');
    expect(data.payload.mine).toBeNull();
  });

  it("picks up the visitor's unfinished row behind a newer finished one", async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await reading(h, wish('Let rain fall.'));
    await leave(h, 'v002');
    const data = (await roomData(A, h.d))!;
    expect(data.latest?.id).toBe('v002');
    expect(data.payload.mine).toMatchObject({ id: 'v001', status: 'read' });
  });
});

describe('POST /api/leave', () => {
  it('leaves the visitor\'s own reading, gives nothing back, and the page stops offering it', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect((await room(h)).body.mine).toMatchObject({ id: 'v001', status: 'read' });
    expect(await leave(h, 'v001')).toEqual({ status: 200, body: { ok: true, id: 'v001', status: 'left', left: 1 } });
    expect((await getRow(h.db, 'v001'))?.status).toBe('left');
    expect((await spent(h)).visitorReadings).toBe(1);
    expect((await room(h)).body.mine).toBeNull();
    expect(await leave(h, 'v001')).toEqual({ status: 409, body: refusal('left') });
    expect(await take(h, 'v001')).toEqual({ status: 409, body: refusal('left') });
  });

  it('refuses another visitor\'s row (404), a taken row (409), a bad id (400) and no viewer (401)', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    expect(await leave(h, 'v001', B)).toEqual({ status: 404, body: refusal('not_found') });
    expect(await leave(h, 'v009')).toEqual({ status: 404, body: refusal('not_found') });
    expect((await read(h, postLeave(post('/api/leave', { id: 'x' }), A, h.d))).status).toBe(400);
    expect((await read(h, postLeave(post('/api/leave', { id: 'v001' }), null as never, h.d))).status).toBe(401);
    await take(h, 'v001');
    expect(await leave(h, 'v001')).toEqual({ status: 409, body: refusal('taken') });
  });

  it('works with the room closed (it spends nothing)', async () => {
    const h = harness({ OWD_ROOM_OPEN: '0' });
    h.env.OWD_ROOM_OPEN = '1';
    await reading(h, wish('Let snow fall.'));
    h.env.OWD_ROOM_OPEN = '0';
    expect((await leave(h, 'v001')).status).toBe(200);
  });
});

describe('the room pass', () => {
  /** n wishes taken one after another (each reading on the lane the last take left), alternating visitors. */
  async function takes(h: Harness, n: number) {
    const who = [A, B, { emailHash: 'c'.repeat(64) }, { emailHash: 'd'.repeat(64) }];
    for (let i = 1; i <= n; i++) {
      const v = who[(i - 1) % who.length]!;
      const r = await reading(h, wish(`Let snow fall ${i}.`), v);
      expect((await take(h, String(r.body.id), v)).status).toBe(200);
    }
  }

  it("stores an unpolled row's drafts on another visitor's page load, after the response", async () => {
    const h = harness();
    await takes(h, 1);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    const pending = collect(h);
    // Runway hangs: the page's answer must not wait for it.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const retrieve = h.runway.retrieve.bind(h.runway);
    h.runway.retrieve = async (id) => (await gate, retrieve(id));
    const rm = await room(h, B);
    expect(rm.body.visitors).toEqual([]);
    expect(pending).toHaveLength(1);
    expect((await getRow(h.db, 'v001'))?.status).toBe('rendering');
    release();
    await Promise.all(pending);
    expect((await getRow(h.db, 'v001'))?.status).toBe('done');
    expect([...h.r2.objects.keys()].filter((k) => k.startsWith('onewishdubplate/room/v001-'))).toHaveLength(2);
    expect(((await room(h, B)).body.visitors as { id: string }[]).map((v) => v.id)).toEqual(['v001']);
  });

  it(`advances at most ${PASS_ROWS} rendering rows a pass, least recently polled first`, async () => {
    const h = harness();
    await takes(h, 4);
    const r1 = await roomPass(h.d);
    expect(r1.advanced).toEqual(['v001', 'v002', 'v003']);
    expect(new Set(h.runway.retrieves).size).toBe(6);
    h.clock.now += 3000;
    const r2 = await roomPass(h.d);
    expect(r2.advanced[0]).toBe('v004');
    expect(r2.advanced).toHaveLength(3);
  });

  it("a stale pass racing the owner's poll never changes a clip key once set, and the stored object matches the key", async () => {
    const h = harness();
    await takes(h, 1);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    // The pass claims v001 and stalls at Runway; 3 s later the owner's own poll stores both clips and lands the row.
    let release!: () => void;
    const stalled = new Promise<void>((r) => (release = r));
    const retrieve = h.runway.retrieve.bind(h.runway);
    let stall = true;
    h.runway.retrieve = async (id) => (stall && (await stalled), retrieve(id));
    const pass = roomPass(h.d);
    await new Promise((r) => setTimeout(r, 0));
    stall = false;
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body.status).toBe('done');
    const keys = (r: VisitorRow | null) => [r?.wished_clip_key, r?.billed_clip_key];
    const set = keys(await getRow(h.db, 'v001'));
    // The pass wakes with its own claimed copy, which has no keys: it must write to the owner's, never make its own.
    release();
    expect((await pass).advanced).toEqual(['v001']);
    expect(keys(await getRow(h.db, 'v001'))).toEqual(set);
    expect((await getRow(h.db, 'v001'))?.status).toBe('done');
    const stored = [...h.r2.objects.keys()].filter((k) => k.includes('/v001-')).sort();
    expect(stored).toEqual([...set].sort());
    for (const k of stored) expect(h.r2.objects.get(k)?.bytes).toEqual(CLIP_BYTES);
  });

  it('ends a row still rendering 30 minutes after its take: open lanes fail and keep their credits, the row is done', async () => {
    const h = harness();
    await takes(h, 2);
    finish(h.runway, 'wished', 'SUCCEEDED');
    h.clock.now = NOW + RENDER_DEADLINE_MS - 1;
    await task(h, 'v001');
    expect((await getRow(h.db, 'v001'))?.status).toBe('rendering'); // the billed lane is still pending
    h.clock.now = NOW + RENDER_DEADLINE_MS;
    const before = h.runway.retrieves.length;
    expect(await task(h, 'v001')).toMatchObject({ status: 200, body: { status: 'done', lanes: { wished: { status: 'succeeded' }, billed: { status: 'failed' } } } });
    expect(h.runway.retrieves.length).toBe(before);
    // The pass ends any other row past it, however many there are.
    expect((await roomPass(h.d)).expired).toEqual(['v002']);
    expect(await getRow(h.db, 'v002')).toMatchObject({ status: 'done', wished_status: 'failed', billed_status: 'failed', wished_refunded_ms: null, billed_refunded_ms: null });
    expect((await spent(h)).creditsDay).toBe(120);
  });

  it('is gated by claimPoll: a row polled under 3 s ago is not asked again', async () => {
    const h = harness();
    await takes(h, 1);
    h.clock.now += 3000;
    await task(h, 'v001');
    expect(h.runway.retrieves).toHaveLength(2);
    await roomPass(h.d);
    expect(h.runway.retrieves).toHaveLength(2);
  });

  it('sweeps a take stuck in taken over 5 minutes: done, both lanes failed, its credits kept', async () => {
    const h = harness();
    const { id } = await insertReading(h.db, { emailHash: A.emailHash, now: NOW, readingDay: DAY, laneHeadSeq: 0, wishJson: JSON.stringify({ text: 'Let snow fall.', paid_by: null, term: null }), arbiterJson: JSON.stringify(outFor('Let snow fall.')) });
    await moveStatus(h.db, id, 'taken', { witnessed_at: new Date(NOW).toISOString() });
    await reserveCredits(h.db, { ...DEFAULT_CAPS }, DAY, MONTH, 60, { id, wished: 24, billed: 36 });
    h.clock.now = NOW + SWEEP_AFTER_MS - 1;
    expect((await roomPass(h.d)).swept).toEqual([]);
    h.clock.now = NOW + SWEEP_AFTER_MS;
    expect((await roomPass(h.d)).swept).toEqual([id]);
    expect(await getRow(h.db, id)).toMatchObject({ status: 'done', wished_status: 'failed', billed_status: 'failed', wished_refunded_ms: null, billed_refunded_ms: null });
    expect((await spent(h)).creditsDay).toBe(60);
    // A witnessed wish stays in the world.
    expect((await room(h)).body.ledger).toMatchObject({ wishes: engineLedger(canonical, 'trunk').wishes + 1 });
  });

  it('sweeps a paid take that got one task on to rendering, so its draft still finishes', async () => {
    const h = harness();
    const { id } = await insertReading(h.db, { emailHash: A.emailHash, now: NOW, readingDay: DAY, laneHeadSeq: 0, wishJson: JSON.stringify({ text: 'Let snow fall.', paid_by: null, term: null }), arbiterJson: JSON.stringify(outFor('Let snow fall.')) });
    await moveStatus(h.db, id, 'taken', { witnessed_at: new Date(NOW).toISOString() });
    await reserveCredits(h.db, { ...DEFAULT_CAPS }, DAY, MONTH, 60, { id, wished: 24, billed: 36 });
    h.runway.tasks.set('task-billed-9-x', { status: 'PENDING' });
    await updateRow(h.db, id, { billed_task_id: 'task-billed-9-x' });
    h.clock.now = NOW + SWEEP_AFTER_MS;
    expect((await roomPass(h.d)).swept).toEqual([id]);
    expect(await getRow(h.db, id)).toMatchObject({ status: 'rendering', wished_status: 'failed', billed_status: 'pending' });
    h.runway.tasks.set('task-billed-9-x', { status: 'SUCCEEDED', output: 'https://runway.example/out/b.mp4' });
    h.clock.now += 3000;
    await roomPass(h.d);
    expect(await getRow(h.db, id)).toMatchObject({ status: 'done', wished_status: 'failed', billed_status: 'succeeded' });
  });

  it('never lets an unpaid take into the world: one stuck in taken with no credits fails and gives its reading back', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    // A take that died between the move and the credits.
    await moveStatus(h.db, 'v001', 'taken', { witnessed_at: new Date(NOW).toISOString() });
    expect((await spent(h)).visitorReadings).toBe(1);
    h.clock.now = NOW + SWEEP_AFTER_MS;
    expect((await roomPass(h.d)).swept).toEqual(['v001']);
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'failed', credits_day: null, reading_refunded_ms: NOW + SWEEP_AFTER_MS });
    expect(await spent(h)).toMatchObject({ visitorReadings: 0, creditsDay: 0 });
    expect((await room(h)).body.ledger).toEqual(engineLedger(canonical, 'trunk'));
    // A late take request for it finds it gone, its reading given back once.
    expect(await take(h, 'v001')).toEqual({ status: 409, body: refusal('gone') });
    expect((await spent(h)).visitorReadings).toBe(0);
  });

  it('keeps sweeping when one stuck row throws', async () => {
    const h = harness();
    for (const v of [A, B]) {
      const r = await reading(h, wish('Let snow fall.'), v);
      await moveStatus(h.db, String(r.body.id), 'taken', { witnessed_at: new Date(NOW).toISOString() });
    }
    h.clock.now = NOW + SWEEP_AFTER_MS;
    let thrown = false;
    const db = tapped(h.db, {
      before: (sql) => {
        if (thrown || !/^UPDATE visitor_nodes SET status = \?2/.test(sql[0]!)) return;
        thrown = true;
        throw new Error('D1_ERROR');
      },
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await roomPass({ ...h.d, env: { ...h.env, DB: db } })).swept).toEqual(['v002']);
    expect(warn).toHaveBeenCalledWith('room', 'sweep v001', 'Error');
    warn.mockRestore();
  });
});

describe('one bad row', () => {
  it('is skipped in the replay and logged by id; the room, the page data and the next take keep working', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    // A row that no longer parses (a bug, or a schema that moved on).
    h.db.raw.exec(`UPDATE visitor_nodes SET arbiter_json = '{"verdict":"ok"}', status = 'done' WHERE id = 'v001'`);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rm = await room(h, B);
    expect(rm.status).toBe(200);
    expect(rm.body.visitors).toEqual([]);
    expect(rm.body.ledger).toEqual(engineLedger(canonical, 'trunk'));
    expect(warn).toHaveBeenCalledWith('room', 'row skipped in the replay', 'v001');
    // A reading still works, on the lane as it replays, and records the real head so its take is fresh.
    const r = await reading(h, wish('Let rain fall.'), B);
    expect(r.body).toMatchObject({ ok: true, id: 'v002' });
    expect((await getRow(h.db, 'v002'))?.lane_head_seq).toBe(1);
    expect((await take(h, 'v002', B)).status).toBe(200);
    warn.mockRestore();
  });

  it('a row apply() refuses is left out, and the rows after it still land', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    await reading(h, wish('Let rain fall.'), B);
    await take(h, 'v002', B);
    // v001 parses, but its stamp cannot be made from what is stored: applying it throws.
    h.db.raw.exec(`UPDATE visitor_nodes SET witnessed_at = 'not a time' WHERE id = 'v001'`);
    for (const id of ['v001', 'v002']) h.db.raw.exec(`UPDATE visitor_nodes SET status = 'done', wished_status = 'failed', billed_status = 'failed' WHERE id = '${id}'`);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rm = await room(h);
    expect(rm.status).toBe(200);
    expect((rm.body.visitors as { id: string }[]).map((v) => v.id)).toEqual(['v002']);
    expect(warn).toHaveBeenCalledWith('room', 'row skipped in the replay', 'v001');
    warn.mockRestore();
  });
});

describe("each stage's clip prefix", () => {
  it('writes a staging draft under onewishdubplate/room-staging/, and its URL is there too', async () => {
    const h = harness({ OWD_ROOM_PREFIX: 'onewishdubplate/room-staging/' });
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    const lanes = (await task(h, 'v001')).body.lanes as Record<string, { url: string }>;
    expect(lanes.wished.url).toMatch(/^https:\/\/media\.studionephele\.com\/onewishdubplate\/room-staging\/v001-wished-[0-9a-f]{32}\.mp4$/);
    expect([...h.r2.objects.keys()].filter((k) => k.includes('/v001-')).every((k) => k.startsWith('onewishdubplate/room-staging/'))).toBe(true);
  });

  it('polls nothing without a prefix, so no clip is written anywhere else', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    h.clock.now += 3000;
    const bare = { ...h.d, env: { ...h.env, OWD_ROOM_PREFIX: undefined } };
    await read(h, getTask('v001', A, bare));
    expect(h.runway.retrieves).toEqual([]);
    expect([...h.r2.objects.keys()].filter((k) => k.includes('/v001-'))).toEqual([]);
  });
});

describe('a wish taken down (hidden)', () => {
  it('leaves the lane, /api/room and the page; its owner sees no clip URL and the next take is fresh', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    expect((await task(h, 'v001')).body.status).toBe('done');
    expect(((await room(h, B)).body.visitors as unknown[]).length).toBe(1);
    expect((await moveStatus(h.db, 'v001', 'hidden', {}, { from: ['done', 'promoted', 'rendering'] })).moved).toBe(true);
    const rm = await room(h, B);
    expect(rm.body.visitors).toEqual([]);
    expect(rm.body.ledger).toEqual(engineLedger(canonical, 'trunk'));
    expect(await task(h, 'v001')).toEqual({ status: 200, body: { ok: true, id: 'v001', status: 'hidden', lanes: { wished: { status: 'succeeded' }, billed: { status: 'succeeded' } } } });
    expect((await room(h)).body.mine).toBeNull();
    // A reading made now starts from the lane without it.
    await reading(h, wish('Let rain fall.'), B);
    expect((await getRow(h.db, 'v002'))?.lane_head_seq).toBe(0);
    expect((await take(h, 'v002', B)).status).toBe(200);
  });

  it('deletes a draft that lands after its wish was taken down mid-render', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    // The download is in flight when Aaron hides the row.
    const download = h.d.fetch;
    h.d.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await moveStatus(h.db, 'v001', 'hidden');
      return download(input, init);
    }) as typeof fetch;
    h.clock.now += 3000;
    await task(h, 'v001');
    expect([...h.r2.objects.keys()].filter((k) => k.includes('/v001-'))).toEqual([]);
    expect(await getRow(h.db, 'v001')).toMatchObject({ status: 'hidden', wished_status: 'pending', wished_clip_key: null });
    // Nothing polls a hidden row again.
    h.clock.now += 3000;
    const before = h.runway.retrieves.length;
    await task(h, 'v001');
    await roomPass(h.d);
    expect(h.runway.retrieves.length).toBe(before);
  });

  it('removes the object and records no key when the hide lands just after the upload finished', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    // The clip is written; the takedown comes in before the Worker records it.
    const put = h.r2.put.bind(h.r2);
    h.r2.put = async (key, value, opts) => {
      await put(key, value, opts);
      if (key.includes('/v001-wished-')) await moveStatus(h.db, 'v001', 'hidden');
    };
    h.clock.now += 3000;
    await task(h, 'v001');
    const row = await getRow(h.db, 'v001');
    expect(row).toMatchObject({ status: 'hidden', wished_status: 'pending', wished_clip_key: null });
    expect([...h.r2.objects.keys()].filter((k) => k.includes('/v001-wished-'))).toEqual([]);
    // The billed lane was polled in the same pass: it landed after the hide, so it is gone too and keeps no key.
    expect(row?.billed_clip_key).toBeNull();
    expect([...h.r2.objects.keys()].filter((k) => k.includes('/v001-'))).toEqual([]);
  });
});

describe('promotion', () => {
  it('keeps a promoted wish in the lane, with the canonical node it became', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await take(h, 'v001');
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    await task(h, 'v001');
    expect((await moveStatus(h.db, 'v001', 'promoted', { promoted_as: 'n011' })).moved).toBe(true);
    const rm = await room(h);
    expect(rm.body.visitors).toMatchObject([{ id: 'v001', status: 'promoted', promoted_as: 'n011' }]);
    expect(rm.body.ledger).toMatchObject({ wishes: engineLedger(canonical, 'trunk').wishes + 1 });
  });

  it('refuses a promoted_as that is not a canonical node id', () => {
    const h = harness();
    h.db.raw.exec("INSERT INTO visitor_nodes (id, seq, email_hash, created_ms, reading_day, lane_head_seq, wish_json, arbiter_json) VALUES ('v001', 1, '" + 'a'.repeat(64) + "', 0, '2026-11-03', 0, '{}', '{}')");
    expect(() => h.db.raw.exec("UPDATE visitor_nodes SET promoted_as = 'v001' WHERE id = 'v001'")).toThrow();
    expect(() => h.db.raw.exec("UPDATE visitor_nodes SET promoted_as = 'n011' WHERE id = 'v001'")).not.toThrow();
  });
});

describe('the closed room\'s log', () => {
  it('names each missing part once per isolate, not on every request', async () => {
    const h = harness({ RUNWAYML_API_SECRET: undefined });
    await reading(h, wish('Let snow fall.'));
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 3; i++) {
      expect((await reading(h, wish('Let snow fall.'))).status).toBe(503);
      await room(h);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('nothing private leaves', () => {
  it('no prompt, task id, email hash, reasoning or secret value in any response body', async () => {
    const h = harness();
    await reading(h, wish('Let snow fall.'));
    await reading(h, wish('Let rain fall.'), B);
    await take(h, 'v001');
    await take(h, 'v002', B);
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'FAILED');
    for (let i = 0; i < 3; i++) {
      h.clock.now += 3000;
      await task(h, 'v001');
      await task(h, 'v002', B);
    }
    await room(h);
    await room(h, B);
    await reading(h, wish('forbiddenword'));
    await reading(h, wish(''));
    const all = h.bodies.join('\n');
    expect(h.bodies.length).toBeGreaterThan(10);
    for (const s of ['PROMPT-GRANT-MARKER', 'PROMPT-PRICE-MARKER', 'REASONING-MARKER', 'LEAKCHECK', A.emailHash, B.emailHash, ...Object.values(SECRETS)]) {
      expect(all.includes(s), s).toBe(false);
    }
    expect(all).not.toMatch(/forbiddenword|nopeword/i);
    for (const id of h.runway.tasks.keys()) expect(all.includes(id)).toBe(false);
  });
});

/** A database whose take (the moveStatus to taken) runs `hook` right after it lands. Batches go to the real statements. */
function afterTake(db: D1Like, hook: () => void): D1Like {
  const inner = new WeakMap<D1Stmt, D1Stmt>();
  const wrap = (s: D1Stmt, sql: string): D1Stmt => {
    const w: D1Stmt = {
      bind: (...v) => wrap(s.bind(...v), sql),
      all: () => s.all(),
      run: () => s.run(),
      first: async <T,>() => {
        const r = await s.first<T>();
        if (r && /^UPDATE visitor_nodes SET status = \?2/.test(sql) && (r as { status?: string }).status === 'taken') hook();
        return r;
      },
    };
    inner.set(w, s);
    return w;
  };
  return { prepare: (sql) => wrap(db.prepare(sql), sql), batch: (st) => db.batch(st.map((x) => inner.get(x) ?? x)) };
}

/** A database that runs `db`'s statements, calling `before` with each one's SQL as it is about to run (a throw there
 *  stands for D1 failing, and nothing runs) and `after` once it has answered (an await there lets another request run
 *  in between). A batch is one call with all of its statements' SQL. */
function tapped(db: D1Like, tap: { before?: (sql: string[]) => void; after?: (sql: string[]) => void | Promise<void> }): D1Like {
  const inner = new WeakMap<D1Stmt, { s: D1Stmt; sql: string }>();
  const around = async <R,>(sql: string[], run: () => Promise<R>): Promise<R> => {
    tap.before?.(sql);
    const r = await run();
    await tap.after?.(sql);
    return r;
  };
  const wrap = (s: D1Stmt, sql: string): D1Stmt => {
    const w: D1Stmt = {
      bind: (...v) => wrap(s.bind(...v), sql),
      all: <T,>() => around([sql], () => s.all<T>()),
      run: () => around([sql], () => s.run()),
      first: <T,>() => around([sql], () => s.first<T>()),
    };
    inner.set(w, { s, sql });
    return w;
  };
  return {
    prepare: (sql) => wrap(db.prepare(sql), sql),
    batch: (st) => around(st.map((x) => inner.get(x)?.sql ?? ''), () => db.batch(st.map((x) => inner.get(x)?.s ?? x))),
  };
}
/** Fires `fn` once, the first time `test` passes. */
const once = <A extends unknown[]>(test: (...a: A) => boolean, fn: () => void | Promise<void>) => {
  let done = false;
  return async (...a: A) => {
    if (done || !test(...a)) return;
    done = true;
    await fn();
  };
};
const OWN_ROW_READ = /^SELECT \* FROM visitor_nodes WHERE id = \?1 AND email_hash = \?2/;
