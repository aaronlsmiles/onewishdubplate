import { describe, expect, it } from 'vitest';
import { APIConnectionError } from '@anthropic-ai/sdk';
import { FALLBACK_BETA } from '@owd/engine/arbiter';
import { seedFor } from '@owd/engine/chain';
import { ledger as engineLedger } from '@owd/engine/ledger';
import { RATIO } from '@owd/engine/runway';
import { world as canonical } from '../world';
import { getRow, usage } from './db';
import type { D1Like, D1Stmt } from './d1';
import { RunwayCallError } from './runway';
import { START_FRAME_KEY } from './store';
import { A, B, CLIP_BYTES, finish, harness, JPEG, NOW, outFor, post, read, SECRETS, textResponse, wishText, type Harness } from './testing/fakes';
import { getRoom, getTask, MESSAGES, postReading, postTake, TAKE_CREDITS, visitorDayLine, type WishDeps } from './wish';

const DAY = '2026-11-03';
const MONTH = '2026-11';
const wish = (text: string, extra: Record<string, unknown> = {}) => ({ text, ...extra });

const reading = (h: Harness, body: unknown, v = A, d: WishDeps = h.d) => read(h, postReading(post('/api/reading', body), v, d));
const take = (h: Harness, id: string, v = A, d: WishDeps = h.d) => read(h, postTake(post('/api/take', { id }), v, d));
const task = (h: Harness, id: string, v = A) => read(h, getTask(id, v, h.d));
const room = (h: Harness, v = A) => read(h, getRoom(v, h.d));
const spent = (h: Harness, hash = A.emailHash) => usage(h.db, hash, DAY, MONTH);
/** The error body the page shows for a code. */
const refusal = (error: keyof typeof MESSAGES) => ({ ok: false, error, message: MESSAGES[error] });

describe('the happy path: a reading, a take, two drafts, two clips', () => {
  it('ends with both clips in R2, the row done and the lane ledger moved', async () => {
    const h = harness();
    const r = await reading(h, wish('Let snow fall on the yard.'));
    expect(r).toEqual({
      status: 200,
      body: { ok: true, id: 'v001', reading: 'The witness reads: Let snow fall on the yard.', paid_by: 'nearest', term: 'forever', verdict: 'accrete', left: 1 },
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
      expect(h.r2.objects.get(key)).toEqual({ bytes: CLIP_BYTES, contentType: 'video/mp4', cacheControl: 'public, max-age=31536000, immutable' });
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
        branch: 'trunk', parent: 'n010', lanes: { wished: lanes.wished, billed: lanes.billed },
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
  ])('refuses a banned word %s with 422, never echoing it, calling nothing and reserving nothing', async (_n, body) => {
    const h = harness();
    const r = await reading(h, body);
    expect(r).toEqual({ status: 422, body: refusal('banned') });
    expect(JSON.stringify(r.body).toLowerCase()).not.toMatch(/forbiddenword|nopeword/);
    expect(h.arbiter.calls).toHaveLength(0);
    expect(await spent(h)).toEqual({ visitorReadings: 0, allReadings: 0, creditsDay: 0, creditsMonth: 0 });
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

  it("refuses with the room's line once the room's day is spent", async () => {
    const h = harness({ OWD_CAP_READINGS_ALL: '1' });
    await reading(h, wish('Let snow fall.'));
    expect(await reading(h, wish('Let rain fall.'), B)).toEqual({ status: 429, body: refusal('room_day') });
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

  it("refuses for the day's budget before taking, and the row ends failed", async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: String(TAKE_CREDITS - 1) });
    await reading(h, wish('Let snow fall.'));
    expect(await take(h, 'v001')).toEqual({ status: 429, body: refusal('budget_day') });
    expect((await getRow(h.db, 'v001'))?.status).toBe('failed');
    expect(h.runway.creates).toHaveLength(0);
    expect(await take(h, 'v001')).toEqual({ status: 409, body: refusal('gone') });
    const m = harness({ OWD_CAP_CREDITS_MONTH: '59' });
    await reading(m, wish('Let snow fall.'));
    expect(await take(m, 'v001')).toEqual({ status: 429, body: refusal('budget_month') });
  });

  it('refuses when the budget goes between the look and the take: the wish leaves the world again', async () => {
    const h = harness({ OWD_CAP_CREDITS_DAY: '60' });
    await reading(h, wish('Let snow fall.'));
    // Someone else's spend lands right after the take moves the row.
    const db = afterTake(h.db, () => h.db.raw.exec(`INSERT INTO quota_global (day, readings, credits) VALUES ('${DAY}', 0, 60) ON CONFLICT (day) DO UPDATE SET credits = 60`));
    const d = { ...h.d, env: { ...h.env, DB: db } };
    expect(await take(h, 'v001', A, d)).toEqual({ status: 429, body: refusal('budget_day') });
    expect((await getRow(h.db, 'v001'))?.status).toBe('failed');
    expect(h.runway.creates).toHaveLength(0);
    expect((await room(h)).body.ledger).toEqual(engineLedger(canonical, 'trunk'));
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
    expect(rm.body).toMatchObject({ lane: 'b4', rendering: 1, branches: [{ id: 'b4', from_node: 'v001' }], left: 1 });
    expect((rm.body.visitors as { id: string }[]).map((v) => v.id)).toEqual(['v001']);
    expect(rm.body.mine).toMatchObject({ id: 'v002', status: 'rendering', branch: 'b4', parent: 'v001', verdict: 'fork', contradicts: 'v001' });
    expect(rm.body.standing).not.toContain('v001');
    expect((await room(h, A)).body.mine).toBeNull();
  });

  it('works with the room closed, and says so', async () => {
    const h = harness({ OWD_ROOM_OPEN: '0' });
    expect((await room(h)).body).toMatchObject({ ok: true, open: false, visitors: [], ledger: engineLedger(canonical, 'trunk'), left: 2 });
    expect(await room(h, null as never)).toEqual({ status: 401, body: refusal('unauthorised') });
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
