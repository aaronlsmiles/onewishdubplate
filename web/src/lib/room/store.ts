// The room's R2: the one start frame it reads, and the visitor drafts it writes. Only the MEDIA binding is used (bucket
// stilldrawn-media, behind media.studionephele.com); nothing here holds an R2 key or calls the S3 API.
import type { ArbiterFrame } from '@owd/engine/arbiter';
import { DATA_URI_MAX } from '@owd/engine/runway';

/** The slice of an R2 bucket binding the room uses. The Worker's MEDIA binding satisfies it; tests pass a Map. */
export interface R2Like {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  put(key: string, value: ReadableStream | ArrayBuffer | Blob, options?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<unknown>;
  /** For a draft that landed after its wish was taken down. */
  delete(key: string): Promise<unknown>;
}
export const isR2 = (v: unknown): v is R2Like =>
  typeof v === 'object' && v !== null && typeof (v as R2Like).get === 'function' && typeof (v as R2Like).put === 'function';

/** n010's billed final, last frame, 1280×720 JPEG (sub-plan D). D5 uploads it with tools/media.py frame. */
export const START_FRAME_KEY = 'onewishdubplate/v1/frames/n010-billed-last.jpg';
/** Anthropic takes an image of up to 5 MB; Runway a data URI of up to DATA_URI_MAX characters. A 1280×720 JPEG is far
 *  under both, so anything near them is not the frame. */
export const START_FRAME_MAX_BYTES = 3_500_000;

export interface StartFrame {
  /** For the arbiter: base64, with the key standing as its path in the logs. */
  arbiter: ArbiterFrame;
  /** For Runway: the same bytes as a data URI. */
  dataUri: string;
}

function base64(bytes: Uint8Array): string {
  let bin = '';
  // In slices, so String.fromCharCode never gets more arguments than the engine allows.
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function loadFrame(media: R2Like): Promise<StartFrame | null> {
  const obj = await media.get(START_FRAME_KEY);
  if (!obj) return null;
  const bytes = new Uint8Array(await obj.arrayBuffer());
  // A JPEG starts FF D8 FF. Anything else (an HTML error page, a PNG under the wrong name) is not sent to anyone.
  if (bytes.length < 3 || bytes.length > START_FRAME_MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  const data = base64(bytes);
  const dataUri = `data:image/jpeg;base64,${data}`;
  if (dataUri.length > DATA_URI_MAX) return null;
  return { arbiter: { path: START_FRAME_KEY, media_type: 'image/jpeg', data }, dataUri };
}

/** One read per isolate and binding: the frame is immutable, so a success is kept. A miss is not kept, so the room
 *  opens as soon as D5's upload lands. */
const frames = new WeakMap<R2Like, Promise<StartFrame | null>>();
export function startFrame(media: R2Like): Promise<StartFrame | null> {
  let p = frames.get(media);
  if (!p) {
    p = loadFrame(media).then(
      (f) => {
        if (!f) frames.delete(media);
        return f;
      },
      (err: unknown) => {
        frames.delete(media);
        throw err;
      },
    );
    frames.set(media, p);
  }
  return p;
}

/** A draft is a few MB (2–3 s at 1280×720); this is far above that, and small enough that a clip with no length
 *  can be held whole in a Worker's memory. */
export const CLIP_MAX_BYTES = 16 * 1024 * 1024;
/** Room clips are cached for an hour, not for ever: they are unreviewed visitor work, and a takedown (the clip deleted
 *  from R2) must stop being served within the hour. */
export const CLIP_HTTP = { contentType: 'video/mp4', cacheControl: 'public, max-age=3600' } as const;

/** Workerd's FixedLengthStream, injected so Node tests can stand one in. */
export type FixedLength = (length: number) => TransformStream<Uint8Array, Uint8Array>;

export type StoreResult = 'stored' | 'too-large' | 'unavailable';

/** Streams a finished draft from Runway's output URL into R2 at `key`. Only a body that says its length, and is not
 *  encoded, streams through a FixedLengthStream (R2 needs a known length, and an encoded body's decoded length is not
 *  its Content-Length). Any other body is read into a Blob, never past CLIP_MAX_BYTES. A fetch that fails is
 *  'unavailable', so the next poll tries again; a clip over the cap is 'too-large', which fails the lane. */
export async function storeClip(media: R2Like, key: string, url: string, doFetch: typeof fetch, fixedLength: FixedLength): Promise<StoreResult> {
  if (!/^https:\/\//.test(url)) return 'unavailable';
  let res: Response;
  try {
    res = await doFetch(url, { signal: AbortSignal.timeout(120_000) });
  } catch {
    return 'unavailable';
  }
  if (!res.ok || res.body === null) {
    await res.body?.cancel().catch(() => {});
    return 'unavailable';
  }
  const lengthHeader = res.headers.get('content-length');
  const length = lengthHeader !== null && /^\d{1,12}$/.test(lengthHeader) ? Number(lengthHeader) : null;
  if (length !== null && length > CLIP_MAX_BYTES) {
    await res.body.cancel().catch(() => {});
    return 'too-large';
  }
  if (length !== null && res.headers.get('content-encoding') === null) {
    const { readable, writable } = fixedLength(length);
    // The put reads while the pipe writes; awaiting either alone first would stall the other.
    await Promise.all([media.put(key, readable, { httpMetadata: { ...CLIP_HTTP } }), res.body.pipeTo(writable)]);
    return 'stored';
  }
  const reader = res.body.getReader();
  // The chunks go into the Blob as they are: no second, joined copy of the clip is made.
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > CLIP_MAX_BYTES) {
      await reader.cancel().catch(() => {});
      return 'too-large';
    }
    chunks.push(value);
  }
  await media.put(key, new Blob(chunks as BlobPart[], { type: CLIP_HTTP.contentType }), { httpMetadata: { ...CLIP_HTTP } });
  return 'stored';
}
