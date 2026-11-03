// The Worker's two clients and its R2 helpers, against stand-in fetches: no request leaves the process.
import { describe, expect, it } from 'vitest';
import { ARBITER_MODEL, callArbiter, FALLBACK_BETA } from '@owd/engine/arbiter';
import { imageToVideoBody, RUNWAY_API_VERSION } from '@owd/engine/runway';
import { arbiterFor, LAWS } from './arbiter';
import { runwayFor, RunwayCallError } from './runway';
import { CLIP_MAX_BYTES, START_FRAME_KEY, startFrame, storeClip } from './store';
import { fakeR2, fixedLength, JPEG, outFor, SECRETS, textResponse } from './testing/fakes';

type Seen = { url: string; init: RequestInit & { headers?: unknown } };
function stand(answer: (url: string, init: RequestInit) => Response | Promise<Response>): typeof fetch & { seen: Seen[] } {
  const seen: Seen[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const req = input instanceof Request ? input : new Request(input, init);
    seen.push({ url: req.url, init: { ...init, method: req.method, headers: Object.fromEntries(req.headers), body: await req.clone().text() } });
    return answer(req.url, init);
  }) as typeof fetch & { seen: Seen[] };
  f.seen = seen;
  return f;
}

describe('the arbiter client', () => {
  it('bundles laws.md', () => {
    expect(LAWS).toMatch(/^One Wish Dubplate: the laws/);
  });

  it('is null without a key', () => {
    for (const k of [undefined, '', '  ', 5]) expect(arbiterFor({ ANTHROPIC_API_KEY: k })).toBeNull();
  });

  it("sends the engine's request through the SDK to Anthropic, with the env's key and the fallback beta", async () => {
    const answer = textResponse(outFor('Let snow fall.'));
    const f = stand(() => Response.json({ id: 'msg_1', type: 'message', role: 'assistant', ...answer }));
    const client = arbiterFor({ ANTHROPIC_API_KEY: SECRETS.ANTHROPIC_API_KEY }, f)!;
    const out = await callArbiter(
      client,
      { wish: { text: 'Let snow fall.', paid_by: null, term: null }, mode: 'readback', standing: [], frameLine: 'x', totals: { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 } },
      { laws: LAWS, banned: [/\bforbiddenword\b/i] },
    );
    expect(out.reading).toBe('The witness reads: Let snow fall.');
    expect(f.seen).toHaveLength(1);
    const { url, init } = f.seen[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    // The pinned SDK sends the key as a bearer token (older ones used x-api-key); either way it is the env's key.
    expect(headers['x-api-key'] ?? headers.authorization?.replace(/^Bearer /, '')).toBe(SECRETS.ANTHROPIC_API_KEY);
    expect(headers['anthropic-beta']).toContain(FALLBACK_BETA);
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe(ARBITER_MODEL);
    expect(body).not.toHaveProperty('betas');
  });
});

describe('the Runway client', () => {
  const body = imageToVideoBody({ model: 'gen4.5', promptImage: 'data:image/jpeg;base64,AAAA', promptText: 'Snow. No text on screen.', duration: 2, seed: 7 });

  it('is null without a key', () => {
    for (const k of [undefined, '', 5]) expect(runwayFor({ RUNWAYML_API_SECRET: k })).toBeNull();
  });

  it('creates against the pinned API version, once, and returns the task id', async () => {
    const f = stand(() => Response.json({ id: 'abc-123' }));
    const r = runwayFor({ RUNWAYML_API_SECRET: SECRETS.RUNWAYML_API_SECRET }, f)!;
    expect(await r.create(body)).toEqual({ id: 'abc-123' });
    expect(f.seen).toHaveLength(1);
    const { url, init } = f.seen[0]!;
    expect([url, init.method]).toEqual(['https://api.dev.runwayml.com/v1/image_to_video', 'POST']);
    expect(init.headers).toMatchObject({ authorization: `Bearer ${SECRETS.RUNWAYML_API_SECRET}`, 'x-runway-version': RUNWAY_API_VERSION, 'content-type': 'application/json' });
    expect(JSON.parse(String(init.body))).toEqual(body);
  });

  it.each([
    [400, true], [401, true], [422, true], [429, true], [408, false], [409, false], [500, false], [503, false],
  ])('reads a %i on create as refused=%s (only a refusal gives credits back)', async (status, refused) => {
    const f = stand(() => new Response('{}', { status }));
    const err = await runwayFor({ RUNWAYML_API_SECRET: 'k' }, f)!.create(body).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RunwayCallError);
    expect((err as RunwayCallError).refused).toBe(refused);
    expect(f.seen).toHaveLength(1);
  });

  it('reads a network failure, a non-JSON answer and an answer with no id as maybe-made (not refused)', async () => {
    for (const f of [
      stand(() => Promise.reject(new TypeError('fetch failed'))),
      stand(() => new Response('<html>', { status: 200 })),
      stand(() => Response.json({ nope: true })),
      stand(() => Response.json({ id: '../../x' })),
    ]) {
      const err = await runwayFor({ RUNWAYML_API_SECRET: 'k' }, f)!.create(body).catch((e: unknown) => e);
      expect((err as RunwayCallError).refused).toBe(false);
    }
  });

  it('retrieves a task, and refuses an id that is not one', async () => {
    const f = stand((url) => Response.json(url.endsWith('/t-1') ? { id: 't-1', status: 'SUCCEEDED', output: ['https://out.example/a.mp4'] } : { status: 'RUNNING' }));
    const r = runwayFor({ RUNWAYML_API_SECRET: 'k' }, f)!;
    expect(await r.retrieve('t-1')).toEqual({ status: 'SUCCEEDED', output: 'https://out.example/a.mp4' });
    expect(await r.retrieve('t-2')).toEqual({ status: 'RUNNING' });
    expect(f.seen.map((s) => [s.url, s.init.method])).toEqual([['https://api.dev.runwayml.com/v1/tasks/t-1', 'GET'], ['https://api.dev.runwayml.com/v1/tasks/t-2', 'GET']]);
    await expect(r.retrieve('../x')).rejects.toBeInstanceOf(RunwayCallError);
    await expect(runwayFor({ RUNWAYML_API_SECRET: 'k' }, stand(() => Response.json({ status: 'DONE?' })))!.retrieve('t')).rejects.toBeInstanceOf(RunwayCallError);
  });
});

describe('the start frame', () => {
  it('is read once per binding and kept', async () => {
    const r2 = fakeR2();
    const a = await startFrame(r2);
    const b = await startFrame(r2);
    expect(a).toBe(b);
    expect(r2.gets).toBe(1);
    expect(a).toEqual({
      arbiter: { path: START_FRAME_KEY, media_type: 'image/jpeg', data: Buffer.from(JPEG).toString('base64') },
      dataUri: `data:image/jpeg;base64,${Buffer.from(JPEG).toString('base64')}`,
    });
  });
  it('is not kept while it is missing, so the upload opens the room', async () => {
    const r2 = fakeR2(null);
    expect(await startFrame(r2)).toBeNull();
    r2.objects.set(START_FRAME_KEY, { bytes: JPEG });
    expect(await startFrame(r2)).not.toBeNull();
    expect(r2.gets).toBe(2);
  });
  it('refuses bytes that are not a JPEG, or far too big to be the frame', async () => {
    expect(await startFrame(fakeR2(new TextEncoder().encode('<html>')))).toBeNull();
    const big = new Uint8Array(3_600_000);
    big.set([0xff, 0xd8, 0xff]);
    expect(await startFrame(fakeR2(big))).toBeNull();
  });
});

describe('storing a draft', () => {
  const bytes = new Uint8Array(1000).fill(7);
  const serve = (headers: Record<string, string> = {}, status = 200) => stand(() => new Response(bytes, { status, headers }));

  it('streams a body of known length through a fixed-length stream', async () => {
    const r2 = fakeR2();
    let asked = 0;
    const fl = (n: number) => ((asked = n), fixedLength(n));
    expect(await storeClip(r2, 'onewishdubplate/room/k.mp4', 'https://out.example/a.mp4', serve({ 'content-length': '1000' }), fl)).toBe('stored');
    expect(asked).toBe(1000);
    expect(r2.objects.get('onewishdubplate/room/k.mp4')).toEqual({ bytes, contentType: 'video/mp4', cacheControl: 'public, max-age=3600' });
  });
  it('reads an encoded body whole, whatever its Content-Length says, and never streams it at that length', async () => {
    const r2 = fakeR2();
    let asked = 0;
    const fl = (n: number) => ((asked = n), fixedLength(n));
    // A gzip body's Content-Length is the encoded size; the fetch hands over the decoded bytes.
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', serve({ 'content-length': '400', 'content-encoding': 'gzip' }), fl)).toBe('stored');
    expect(asked).toBe(0);
    expect(r2.objects.get('k')).toEqual({ bytes, contentType: 'video/mp4', cacheControl: 'public, max-age=3600' });
  });
  it('caps a clip at 16 MiB, with a length or without one', async () => {
    expect(CLIP_MAX_BYTES).toBe(16 * 1024 * 1024);
    const r2 = fakeR2();
    const big = () => new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 17; i++) c.enqueue(new Uint8Array(1024 * 1024));
        c.close();
      },
    });
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', stand(() => new Response(big(), { status: 200 })), fixedLength)).toBe('too-large');
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', stand(() => new Response(big(), { status: 200, headers: { 'content-encoding': 'br', 'content-length': '10' } })), fixedLength)).toBe('too-large');
    expect(r2.objects.has('k')).toBe(false);
  });
  it('reads a body of unknown length whole, up to the cap', async () => {
    const r2 = fakeR2();
    const chunked = stand(() => new Response(new Blob([bytes]).stream(), { status: 200 }));
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', chunked, fixedLength)).toBe('stored');
    expect(r2.objects.get('k')?.bytes).toEqual(bytes);
  });
  it('refuses a clip over the cap, an http URL and a failed download', async () => {
    const r2 = fakeR2();
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', serve({ 'content-length': String(CLIP_MAX_BYTES + 1) }), fixedLength)).toBe('too-large');
    expect(await storeClip(r2, 'k', 'http://out.example/a.mp4', serve(), fixedLength)).toBe('unavailable');
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', serve({}, 403), fixedLength)).toBe('unavailable');
    expect(await storeClip(r2, 'k', 'https://out.example/a.mp4', stand(() => Promise.reject(new Error('x'))), fixedLength)).toBe('unavailable');
    expect(r2.objects.has('k')).toBe(false);
  });
});
