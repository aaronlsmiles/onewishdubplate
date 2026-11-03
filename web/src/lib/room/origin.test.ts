import { describe, expect, it } from 'vitest';
import { acceptableJson, MAX_BODY_BYTES, readBody, sameOrigin } from './origin';

const url = new URL('https://onewishdubplate.studionephele.com/api/whoami');
const req = (h: Record<string, string>) => new Request(url, { method: 'POST', headers: h });
describe('sameOrigin', () => {
  it.each([
    [{ origin: 'https://onewishdubplate.studionephele.com' }, true],
    [{ origin: 'https://onewishdubplate.studionephele.com', 'sec-fetch-site': 'same-origin' }, true],
    [{ origin: 'https://onewishdubplate.studionephele.com', 'sec-fetch-site': 'same-site' }, false],
    [{ origin: 'https://staging-onewishdubplate.studionephele.com' }, false],
    [{ origin: 'null' }, false],
    [{}, false],
  ])('%j → %s', (h, ok) => expect(sameOrigin(req(h), url)).toBe(ok));
});

describe('acceptableJson', () => {
  const post = (h: Record<string, string>) => new Request(url, { method: 'POST', headers: h });
  it.each([
    [{ 'content-type': 'application/json', 'content-length': '24' }, true],
    [{ 'content-type': 'Application/JSON; charset=UTF-8', 'content-length': '4096' }, true],
    [{ 'content-type': 'application/json', 'content-length': '4097' }, false],
    [{ 'content-type': 'application/json', 'content-length': '-1' }, false],
    [{ 'content-type': 'application/json', 'content-length': '1e3' }, false],
    [{ 'content-type': 'application/json' }, true],
    [{ 'content-type': 'application/json', 'content-length': '5000' }, false],
    [{ 'content-type': 'application/json', 'content-length': 'abc' }, false],
    [{ 'content-type': 'application/json', 'content-length': '' }, false],
    [{ 'content-type': 'multipart/form-data; boundary=x', 'content-length': '24' }, false],
    [{ 'content-type': 'text/plain', 'content-length': '24' }, false],
    [{ 'content-type': 'application/jsonx', 'content-length': '24' }, false],
    [{ 'content-length': '24' }, false],
  ])('%j → %s', (h, ok) => expect(acceptableJson(post(h))).toBe(ok));
});

describe('readBody', () => {
  /** A body streamed in 1000-byte chunks with no Content-Length, as a chunked POST arrives; counts what was pulled. */
  function chunked(total: number, byte = 0x61) {
    const seen = { pulled: 0, cancelled: false };
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (seen.pulled >= total) return c.close();
        const n = Math.min(1000, total - seen.pulled);
        seen.pulled += n;
        c.enqueue(new Uint8Array(n).fill(byte));
      },
      cancel() { seen.cancelled = true; },
    }, { highWaterMark: 0 });
    const request = new Request(url, { method: 'POST', body: stream, duplex: 'half' } as RequestInit);
    return { request, seen };
  }
  const body = (b: BodyInit) => new Request(url, { method: 'POST', body: b });

  it('accepts a normal body', async () => expect(await readBody(body('{"text":"a wish"}'))).toBe('{"text":"a wish"}'));
  it('accepts a body of exactly 4096 bytes', async () => expect(await readBody(chunked(MAX_BODY_BYTES).request)).toHaveLength(MAX_BODY_BYTES));
  it('accepts a request with no body as empty', async () => expect(await readBody(new Request(url, { method: 'POST' }))).toBe(''));
  it('refuses a 5000-byte chunked body', async () => expect(await readBody(chunked(5000).request)).toBeNull());
  it('stops reading a much larger body once past the limit, and cancels it', async () => {
    const { request, seen } = chunked(1_000_000);
    expect(await readBody(request)).toBeNull();
    expect(seen.pulled).toBeLessThan(10_000);
    expect(seen.cancelled).toBe(true);
  });
  it('counts bytes, not UTF-16 units: 3000 euro signs (9000 bytes) are refused', async () => {
    const euros = '€'.repeat(3000);
    expect(euros.length).toBeLessThanOrEqual(MAX_BODY_BYTES);
    expect(await readBody(body(euros))).toBeNull();
  });
  it('refuses a body that is not UTF-8', async () => expect(await readBody(body(new Uint8Array([0x76, 0x3d, 0xff, 0xfe])))).toBeNull());
  // getReader() throws on a locked or already-read body: that is a bad request (null, so a 400), never a 500.
  it('gives null for a body that is already locked', async () => {
    const r = body('{}');
    r.body!.getReader();
    expect(await readBody(r)).toBeNull();
  });
  it('gives null for a body that was already read', async () => {
    const r = body('{}');
    await r.text();
    expect(await readBody(r)).toBeNull();
  });
  it('refuses a body whose stream fails', async () => {
    const stream = new ReadableStream<Uint8Array>({ pull(c) { c.error(new Error('reset')); } });
    expect(await readBody(new Request(url, { method: 'POST', body: stream, duplex: 'half' } as RequestInit))).toBeNull();
  });
});
