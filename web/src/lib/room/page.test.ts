import { describe, expect, it } from 'vitest';
import { world as canonical } from '../world';
import { insertReading, moveStatus, updateRow } from './db';
import { handleForm, FORM_MAX_BYTES } from './form';
import { errorFor, MASKED_WISH, roomPage, START_POSTER } from './page';
import { A, B, finish, harness, outFor, post, type Harness } from './testing/fakes';
import { getTask, MESSAGES, roomData } from './wish';

const form = (body: Record<string, string>, type = 'application/x-www-form-urlencoded'): Request =>
  new Request('https://staging-onewishdubplate.studionephele.com/room', { method: 'POST', headers: { 'content-type': type }, body: new URLSearchParams(body).toString() });
const page = async (h: Harness, v = A, search = '') => roomPage((await roomData(v, h.d))!, v, canonical, search);

/** Reads, takes and finishes a wish for a visitor (both drafts rendered unless told). */
async function done(h: Harness, v: typeof A, text: string, lanes: ('SUCCEEDED' | 'FAILED')[] = ['SUCCEEDED', 'SUCCEEDED']) {
  expect(await handleForm(form({ action: 'reading', text }), v, h.d)).toBe('/room');
  const id = (await h.db.prepare('SELECT id FROM visitor_nodes ORDER BY seq DESC LIMIT 1').first<{ id: string }>())!.id;
  expect(await handleForm(form({ action: 'take', id }), v, h.d)).toBe('/room');
  finish(h.runway, 'wished', lanes[0]!);
  finish(h.runway, 'billed', lanes[1]!);
  h.clock.now += 3000;
  await getTask(id, v, h.d);
  return id;
}

describe('the form path (no script)', () => {
  it('runs a reading, a take and a leave through the api\'s own handlers and answers back to /room', async () => {
    const h = harness();
    expect(await handleForm(form({ action: 'reading', text: 'Let snow fall on the yard.', paid_by: '', term: '' }), A, h.d)).toBe('/room');
    expect(h.arbiter.calls).toHaveLength(1);
    const p = await page(h);
    expect(p.wishbox).toMatchObject({ kind: 'read', id: 'v001', wish: 'Let snow fall on the yard.', reading: 'The witness reads: Let snow fall on the yard.', verdict: 'accrete', after: 'n010', contradicts: null });
    expect(await handleForm(form({ action: 'take', id: 'v001' }), A, h.d)).toBe('/room');
    expect((await page(h)).wishbox).toMatchObject({ kind: 'rendering', id: 'v001' });
    expect(await handleForm(form({ action: 'reading', text: 'A second wish.' }), A, h.d)).toBe('/room');
    expect(await handleForm(form({ action: 'leave', id: 'v002' }), A, h.d)).toBe('/room');
    // The latest row is now a left reading, but v001 is still rendering behind it: the wishbox picks that up (spec 1). The page hides the
    // form while drafts render, so this is only reachable by hand.
    expect((await page(h)).wishbox).toMatchObject({ kind: 'rendering', id: 'v001' });
    // Once v001 is done and nothing is unfinished, the wishbox is idle, and "just done" still names the latest row of all.
    finish(h.runway, 'wished', 'SUCCEEDED');
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    await getTask('v001', A, h.d);
    const after = await page(h, A, '?w=v001');
    expect(after.wishbox).toEqual({ kind: 'idle' });
    expect(after.justDone).toBeNull(); // the latest row of all is v002, which was left
  });

  it.each([
    ['an empty wish', { action: 'reading', text: '' }, 'wish_length'],
    ['no wish field', { action: 'reading' }, 'bad_request'],
    ['a wish of 401 characters', { action: 'reading', text: 'x'.repeat(401) }, 'wish_length'],
    ['a field of 121 characters', { action: 'reading', text: 'ok', paid_by: 'y'.repeat(121) }, 'field_length'],
    ['a banned wish', { action: 'reading', text: 'the forbiddenword here' }, 'banned'],
    ['an unknown action', { action: 'burn' }, 'bad_request'],
    ['no action', {}, 'bad_request'],
    ['a take of no such reading', { action: 'take', id: 'v099' }, 'not_found'],
    ['a take with a bad id', { action: 'take', id: '../x' }, 'bad_request'],
    ['a leave of no such reading', { action: 'leave', id: 'v099' }, 'not_found'],
  ])('sends %s back with ?e=%s', async (_n, body, code) => {
    const h = harness();
    expect(await handleForm(form(body), A, h.d)).toBe(`/room?e=${code}`);
  });

  it('says a wish the room cannot read counts, and that a second take is refused', async () => {
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'Let snow fall.' }), A, h.d);
    expect(await handleForm(form({ action: 'take', id: 'v001' }), A, h.d)).toBe('/room');
    expect(await handleForm(form({ action: 'take', id: 'v001' }), A, h.d)).toBe('/room?e=taken');
    await handleForm(form({ action: 'reading', text: 'Another.' }), A, h.d);
    expect(await handleForm(form({ action: 'leave', id: 'v002' }), A, h.d)).toBe('/room');
    expect(await handleForm(form({ action: 'take', id: 'v002' }), A, h.d)).toBe('/room?e=left');
  });

  it('says the visitor\'s day is spent (visitor_day) and another visitor\'s reading is not theirs', async () => {
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'one' }), A, h.d);
    await handleForm(form({ action: 'reading', text: 'two' }), A, h.d);
    expect(await handleForm(form({ action: 'reading', text: 'three' }), A, h.d)).toBe('/room?e=visitor_day');
    expect(await handleForm(form({ action: 'take', id: 'v001' }), B, h.d)).toBe('/room?e=not_found');
  });

  it('refuses a body that is not urlencoded, too large or not text', async () => {
    const h = harness();
    expect(await handleForm(form({ action: 'reading', text: 'x' }, 'application/json'), A, h.d)).toBe('/room?e=bad_request');
    expect(await handleForm(form({ action: 'reading', text: 'x'.repeat(FORM_MAX_BYTES) }), A, h.d)).toBe('/room?e=bad_request');
    expect(h.arbiter.calls).toHaveLength(0);
  });

  it('only ever names a code the page can show', async () => {
    const h = harness({ OWD_ROOM_OPEN: '0' });
    const to = await handleForm(form({ action: 'reading', text: 'x' }), A, h.d);
    expect(to).toBe('/room?e=closed');
    expect(errorFor('closed', { readingsVisitor: 2 })?.message).toBe(MESSAGES.closed);
  });
});

describe('errorFor', () => {
  it('shows each of the api\'s lines for its code, the visitor\'s day worded for the cap, and nothing for any other query', () => {
    for (const code of Object.keys(MESSAGES)) expect(errorFor(code, { readingsVisitor: 2 })).toEqual({ code, message: MESSAGES[code as keyof typeof MESSAGES] });
    expect(errorFor('visitor_day', { readingsVisitor: 2 })?.message).toBe('You have made today’s two wishes. Come back tomorrow.'.replace('’', "'"));
    expect(errorFor('visitor_day', { readingsVisitor: 1 })?.message).toBe("You have made today's wish. Come back tomorrow.");
    for (const bad of ['', 'toString', '__proto__', 'constructor', '<script>', 'MESSAGES']) expect(errorFor(bad, { readingsVisitor: 2 })).toBeNull();
    expect(errorFor(null, { readingsVisitor: 2 })).toBeNull();
  });
});

describe('the room page data', () => {
  it('draws no lane for an empty room, and an idle wishbox with the visitor\'s wishes left', async () => {
    const p = await page(harness());
    expect(p.ids).toEqual([]);
    expect(p.wishbox).toEqual({ kind: 'idle' });
    expect(p).toMatchObject({ open: true, left: 2, perDay: 2, selected: 'n010', error: null, justDone: null });
    expect(p.world.branches.map((b) => b.id)).not.toContain('visitors');
  });

  it('shows a finished wish on the lane, its prompts nowhere, and tells the visitor who arrived after it finished', async () => {
    const h = harness();
    const id = await done(h, A, 'Let snow fall on the yard.');
    const p = await page(h, A, `?w=${id}`);
    expect(p.ids).toEqual([id]);
    expect(p.selected).toBe(id);
    expect(p.justDone).toBe(id);
    expect(p.world.branches.find((b) => b.id === 'visitors')).toMatchObject({ from_node: 'n010' });
    const node = p.world.nodes.find((n) => n.id === id)!;
    expect(node.branch).toBe('visitors');
    expect(node.wish.text).toBe('Let snow fall on the yard.');
    expect(JSON.stringify(p.world.nodes.filter((n) => n.id === id))).not.toMatch(/PROMPT-|REASONING-MARKER/);
    expect(p.infos.get(id)).toMatchObject({ label: 'v1', mine: true, ready: true, promotedAs: null });
    expect(p.infos.get(id)!.lanes.wished).toMatchObject({ status: 'succeeded', seconds: 2, credits: 24 });
    expect(p.infos.get(id)!.lanes.billed).toMatchObject({ status: 'succeeded', seconds: 3, credits: 36 });
    expect(p.infos.get(id)!.lanes.wished.url).toMatch(/^https:\/\/media\.studionephele\.com\/onewishdubplate\/room\//);
    expect(p.tiles.get(id)).toEqual({ label: 'v1', promotedAs: null, pending: false });
  });

  it('says a failed draft has no clip', async () => {
    const h = harness();
    const id = await done(h, A, 'Let snow fall.', ['SUCCEEDED', 'FAILED']);
    const lanes = (await page(h)).infos.get(id)!.lanes;
    expect(lanes.wished.url).not.toBeNull();
    expect(lanes.billed).toMatchObject({ status: 'failed', url: null });
  });

  it('holds back another visitor\'s words until their drafts are ready, but not the visitor\'s own', async () => {
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'Mine, still rendering.' }), A, h.d);
    await handleForm(form({ action: 'take', id: 'v001' }), A, h.d);
    const mine = await page(h, A);
    const theirs = await page(h, B);
    expect(mine.world.nodes.find((n) => n.id === 'v001')!.wish.text).toBe('Mine, still rendering.');
    expect(mine.tiles.get('v001')).toMatchObject({ pending: true });
    const hidden = theirs.world.nodes.find((n) => n.id === 'v001')!;
    expect(hidden.wish.text).toBe(MASKED_WISH);
    expect(hidden.arbiter.reading).toBe('');
    expect(JSON.stringify(theirs.world.nodes.filter((n) => n.id === 'v001'))).not.toContain('Mine, still rendering');
    // The ledger's shape is still there, so the lane's geometry and totals hold.
    expect(hidden.arbiter.debt.kind).toBe('standing');
  });

  it('keeps a drafting visitor\'s clip URLs off another visitor\'s page until the wish is ready, but shows the owner theirs', async () => {
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'One draft done, one still going.' }), A, h.d);
    await handleForm(form({ action: 'take', id: 'v001' }), A, h.d);
    finish(h.runway, 'wished', 'SUCCEEDED');
    h.clock.now += 3000;
    await getTask('v001', A, h.d);
    const mine = await page(h, A);
    const theirs = await page(h, B);
    expect(mine.infos.get('v001')!.lanes.wished.url).toMatch(/^https:\/\/media\.studionephele\.com\//);
    expect(theirs.infos.get('v001')!.lanes.wished).toMatchObject({ status: 'succeeded', url: null });
    const node = JSON.stringify(theirs.world.nodes.find((n) => n.id === 'v001'));
    expect(node).not.toContain('media.studionephele.com');
    expect(node).not.toContain('v001-wished-');
    // Once both drafts are in, the wish is ready and everyone sees it.
    finish(h.runway, 'billed', 'SUCCEEDED');
    h.clock.now += 3000;
    await getTask('v001', A, h.d);
    expect((await page(h, B)).infos.get('v001')!.lanes.wished.url).toMatch(/^https:\/\/media\.studionephele\.com\//);
  });

  it('opens a visitor\'s own rendering wish where they left it, and a reading they have not taken', async () => {
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'Taking this.' }), A, h.d);
    expect((await page(h)).wishbox.kind).toBe('read');
    await handleForm(form({ action: 'take', id: 'v001' }), A, h.d);
    const p = await page(h);
    expect(p.wishbox).toMatchObject({ kind: 'rendering', id: 'v001', reading: 'The witness reads: Taking this.', lanes: { wished: 'pending', billed: 'pending' } });
    expect(START_POSTER).toBe('/world/stills/n010-start.webp');
  });

  it('shows the closed room, the visitor\'s spent day and a refusal from the query', async () => {
    expect((await page(harness({ OWD_ROOM_OPEN: '0' }))).open).toBe(false);
    const h = harness();
    await handleForm(form({ action: 'reading', text: 'one' }), A, h.d);
    await handleForm(form({ action: 'reading', text: 'two' }), A, h.d);
    expect((await page(h, A, '?e=visitor_day')).left).toBe(0);
    expect((await page(h, A, '?e=visitor_day')).error?.message).toBe("You have made today's two wishes. Come back tomorrow.");
    expect((await page(h, B)).left).toBe(2);
  });

  it('promoted wishes keep their tile and name the node they became', async () => {
    const h = harness();
    const id = await done(h, A, 'Promote me.');
    await moveStatus(h.db, id, 'promoted');
    await updateRow(h.db, id, { promoted_as: 'n011' });
    const p = await page(h, B);
    expect(p.tiles.get(id)).toEqual({ label: 'v1', promotedAs: 'n011', pending: false });
    expect(p.infos.get(id)!.ready).toBe(true);
    void insertReading; void post; void outFor;
  });
});
