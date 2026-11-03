/** A POST from this host only: the browser's Origin must be this one, and a Sec-Fetch-Site, when sent, must say
 *  same-origin. Astro's own checkOrigin runs first and refuses a cross-site form POST, but it lets a request with no
 *  Origin through; this refuses that too. */
export function sameOrigin(request: Request, url: URL): boolean {
  const site = request.headers.get('sec-fetch-site');
  return request.headers.get('origin') === url.origin && (site === null || site === 'same-origin');
}

/** The room's POSTs carry a wish or an id, so they take only a JSON body of up to 4 KiB. This checks the headers before
 *  the body is read: the content type, and the Content-Length when there is one (a POST over HTTP/2 or HTTP/3 needn't
 *  send it, so its absence is allowed). readBody bounds the body itself as it reads. */
export const MAX_BODY_BYTES = 4096;
export function acceptableJson(request: Request): boolean {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const length = request.headers.get('content-length');
  if (type !== 'application/json') return false;
  return length === null || (/^\d{1,5}$/.test(length) && Number(length) <= MAX_BODY_BYTES);
}

/** The request's body as UTF-8 text, read a chunk at a time and never past maxBytes: once the running byte count
 *  passes it the stream is cancelled and the answer is null, whatever Content-Length said (a chunked POST sends none).
 *  Null too for a body that is not valid UTF-8, a stream that fails, or a body already locked or read. No body reads
 *  as ''. */
export async function readBody(request: Request, maxBytes = MAX_BODY_BYTES): Promise<string | null> {
  if (request.body === null) return '';
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    // Inside the try: getReader() throws on a locked or already-read body, which is a bad request, not a crash.
    reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!ArrayBuffer.isView(value)) throw new TypeError('not a byte stream');
      total += value.byteLength;
      if (total > maxBytes) throw new RangeError('body too large');
      chunks.push(value);
    }
  } catch {
    await reader?.cancel().catch(() => {});
    return null;
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
