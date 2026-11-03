// Test helpers (not a test; never imported by src/pages or the middleware): fakes for Anthropic, Runway, R2, the clock
// and the download, so the wish path runs end to end on fake-d1 with no network.
import type { ArbiterClient, ArbiterParams, ArbiterResponse } from '@owd/engine/arbiter';
import type { ImageToVideoBody } from '@owd/engine/runway';
import type { ArbiterOut } from '@owd/engine/schema';
import { world as canonical } from '../../world';
import type { RoomEnv } from '../gate';
import { RunwayCallError, type RoomRunway, type RunwayStatus, type RunwayTask } from '../runway';
import type { R2Like } from '../store';
import { START_FRAME_KEY } from '../store';
import type { WishDeps } from '../wish';
import { fakeD1 } from './fake-d1';

/** Values a leak would show: none of them may appear in any response. */
export const SECRETS = {
  ANTHROPIC_API_KEY: 'fake-anthropic-0000-LEAKCHECK',
  RUNWAYML_API_SECRET: 'key_fake_0000_LEAKCHECK_runway',
  OWD_EMAIL_SALT: 'salt-fake-0000-LEAKCHECK-0123456789',
  // Invented patterns only (never a real banned word).
  OWD_BANNED: '# test list\n\\bforbiddenword\\b\n\\bnopeword\\b\n',
} as const;
export const A = { emailHash: 'a'.repeat(64) };
export const B = { emailHash: 'b'.repeat(64) };
export const NOW = Date.UTC(2026, 10, 3, 12);

/** The smallest bytes that pass as the start frame: a JPEG's first three bytes, then filler. */
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);

export type FakeR2 = R2Like & { objects: Map<string, { bytes: Uint8Array; contentType?: string; cacheControl?: string }>; gets: number };
/** A bucket in a Map. A put reads a stream to the end, as R2 does. */
export function fakeR2(frame: Uint8Array | null = JPEG): FakeR2 {
  const objects: FakeR2['objects'] = new Map();
  if (frame) objects.set(START_FRAME_KEY, { bytes: frame });
  const r2: FakeR2 = {
    objects,
    gets: 0,
    async get(key) {
      r2.gets++;
      const o = objects.get(key);
      return o ? { arrayBuffer: async () => o.bytes.slice().buffer } : null;
    },
    async put(key, value, opts) {
      const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(await new Response(value).arrayBuffer());
      objects.set(key, { bytes, contentType: opts?.httpMetadata?.contentType, cacheControl: opts?.httpMetadata?.cacheControl });
    },
    async delete(key) {
      objects.delete(key);
    },
  };
  return r2;
}

/** A valid answer for a wish: the price quotes the wish itself, so the engine's validate() passes it. The prompts carry
 *  markers a leak check can look for. */
export function outFor(wish: string, over: Partial<ArbiterOut> = {}): ArbiterOut {
  return {
    reading: `The witness reads: ${wish}`,
    fields: { paid_by: 'nearest', term: 'forever' },
    verdict: 'accrete',
    contradicts: null,
    grant: { text: 'Snow settles on the yard.', prompt: `PROMPT-GRANT-MARKER snow settles. No text on screen.`, at_seconds: 0 },
    price: { text: 'The lamps go dark.', taken_from: wish, prompt: `PROMPT-PRICE-MARKER the lamps go dark after one second. No text on screen.`, at_seconds: 1 },
    debt: { kind: 'standing' },
    reasoning: 'REASONING-MARKER because.',
    ...over,
  };
}

export const textResponse = (out: unknown): ArbiterResponse => ({
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  stop_details: null,
  content: [{ type: 'text', text: JSON.stringify(out) }],
  usage: { input_tokens: 900, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
});

/** The wish the user turn carries (its "Wish:" line). */
export function wishText(params: ArbiterParams): string {
  const c = params.messages[0]?.content;
  const text = typeof c === 'string' ? c : (c?.find((b) => b.type === 'text') as { text?: string } | undefined)?.text ?? '';
  const quoted = /^Wish: (".*")$/m.exec(text)?.[1];
  return quoted === undefined ? '' : (JSON.parse(quoted) as string);
}

/** What the fake arbiter does for a call: answer with this, or throw this. */
export type ArbiterStep = ArbiterResponse | Error | ((params: ArbiterParams) => ArbiterResponse | Error | Promise<ArbiterResponse | Error>);
export type FakeArbiter = ArbiterClient & { calls: ArbiterParams[]; script: ArbiterStep[] };
/** Follows its script, one step a call; past the script, a valid accrete for the wish asked. */
export function fakeArbiter(script: ArbiterStep[] = []): FakeArbiter {
  const a: FakeArbiter = {
    calls: [],
    script,
    async create(params) {
      a.calls.push(params);
      const step = a.script.shift() ?? ((p: ArbiterParams) => textResponse(outFor(wishText(p))));
      const r = typeof step === 'function' ? await step(params) : step;
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return a;
}

export type FakeRunway = RoomRunway & {
  creates: ImageToVideoBody[];
  retrieves: string[];
  /** What a create does, by lane (told apart by duration: 2 s wished, 3 s billed). */
  onCreate: (body: ImageToVideoBody) => { id: string } | Error;
  /** A task's state, by id. */
  tasks: Map<string, RunwayTask>;
};
let taskN = 0;
export function fakeRunway(): FakeRunway {
  const r: FakeRunway = {
    creates: [],
    retrieves: [],
    tasks: new Map(),
    onCreate: (body) => ({ id: `task-${body.duration === 2 ? 'wished' : 'billed'}-${String(++taskN).padStart(4, '0')}-LEAKCHECK` }),
    async create(body) {
      r.creates.push(body);
      const out = r.onCreate(body);
      if (out instanceof Error) throw out;
      r.tasks.set(out.id, { status: 'PENDING' });
      return out;
    },
    async retrieve(id) {
      r.retrieves.push(id);
      const t = r.tasks.get(id);
      if (!t) throw new RunwayCallError(404);
      return t;
    },
  };
  return r;
}
/** Sets every task of a lane (by its id's lane tag) to a status, with an output URL for a success. */
export function finish(r: FakeRunway, lane: 'wished' | 'billed', status: RunwayStatus): void {
  for (const id of r.tasks.keys()) if (id.includes(`-${lane}-`)) r.tasks.set(id, status === 'SUCCEEDED' ? { status, output: `https://runway.example/out/${id}.mp4` } : { status });
}

/** The download: any https URL answers with a small MP4-ish body and its length. */
export const CLIP_BYTES = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 9, 9, 9, 9]);
export function fakeDownload(): typeof fetch & { urls: string[] } {
  const urls: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return new Response(CLIP_BYTES, { status: 200, headers: { 'content-length': String(CLIP_BYTES.length), 'content-type': 'video/mp4' } });
  }) as typeof fetch & { urls: string[] };
  f.urls = urls;
  return f;
}

/** Node has no FixedLengthStream: a pass-through that checks the length, as workerd's does. */
export const fixedLength = (length: number): TransformStream<Uint8Array, Uint8Array> => {
  let seen = 0;
  return new TransformStream({
    transform(chunk, ctl) {
      seen += chunk.byteLength;
      if (seen > length) throw new RangeError('too long');
      ctl.enqueue(chunk);
    },
    flush() {
      if (seen !== length) throw new RangeError('too short');
    },
  });
};

export interface Harness {
  d: WishDeps;
  env: RoomEnv;
  db: ReturnType<typeof fakeD1>;
  r2: FakeR2;
  arbiter: FakeArbiter;
  runway: FakeRunway;
  download: ReturnType<typeof fakeDownload>;
  clock: { now: number };
  /** Every response body the harness has seen, for the leak checks. */
  bodies: string[];
}

/** A room that is open, with every binding and secret in place, on a fresh database at NOW. */
export function harness(envOver: Partial<RoomEnv> = {}): Harness {
  const db = fakeD1();
  const r2 = fakeR2();
  const arbiter = fakeArbiter();
  const runway = fakeRunway();
  const download = fakeDownload();
  const clock = { now: NOW };
  const env: RoomEnv = { OWD_ROOM_OPEN: '1', OWD_ROOM_PREFIX: 'onewishdubplate/room/', DB: db, MEDIA: r2, ...SECRETS, ...envOver };
  let hex = 0;
  const d: WishDeps = {
    env,
    now: () => clock.now,
    world: canonical,
    laws: 'The laws (test).',
    arbiter: (e) => (typeof e.ANTHROPIC_API_KEY === 'string' && e.ANTHROPIC_API_KEY ? arbiter : null),
    runway: (e) => (typeof e.RUNWAYML_API_SECRET === 'string' && e.RUNWAYML_API_SECRET ? runway : null),
    fetch: download,
    fixedLength,
    randomHex: () => (++hex).toString(16).padStart(32, 'f'),
  };
  return { d, env, db, r2, arbiter, runway, download, clock, bodies: [] };
}

export const post = (path: string, body: unknown, headers: Record<string, string> = {}): Request =>
  new Request(`https://staging-onewishdubplate.studionephele.com${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** A response's status and parsed body, recorded on the harness for the leak checks. */
export async function read(h: Harness, res: Response | Promise<Response>): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await res;
  const text = await r.text();
  h.bodies.push(text);
  return { status: r.status, body: JSON.parse(text) as Record<string, unknown> };
}
