// The wish path's real deps: the Worker's env, its clock, the canonical world, the bundled laws and the two clients.
// The api routes import this; unit tests never do (runtime.ts imports cloudflare:workers), they build their own deps.
import { world } from '../world';
import { arbiterFor, LAWS } from './arbiter';
import { roomEnv } from './runtime';
import { outputUrl } from './upstream';
import { runwayFor } from './runway';
import type { FixedLength } from './store';
import type { WishDeps } from './wish';

/** workerd's stream of a declared length, which R2's put needs for a body whose size it can't see. */
declare const FixedLengthStream: new (length: number) => TransformStream<Uint8Array, Uint8Array>;

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** The request's ctx.waitUntil, which the Cloudflare adapter puts on locals as cfContext. */
export function waitUntilOf(locals: object): WishDeps['waitUntil'] {
  const ctx = (locals as { cfContext?: { waitUntil?: (p: Promise<unknown>) => void } }).cfContext;
  return typeof ctx?.waitUntil === 'function' ? (p) => ctx.waitUntil!(p) : undefined;
}

export function liveDeps(waitUntil?: WishDeps['waitUntil']): WishDeps {
  return {
    env: roomEnv,
    now: Date.now,
    world,
    laws: LAWS,
    arbiter: (env) => arbiterFor(env),
    runway: (env) => runwayFor(env),
    // A finished draft's address; a local build alone may point it at the e2e's fake server (upstream.ts).
    fetch: (input, init) => fetch(typeof input === 'string' ? outputUrl(input, roomEnv as { LOCAL_RUNWAY_BASE?: unknown }) : input, init),
    fixedLength: ((length) => new FixedLengthStream(length)) satisfies FixedLength,
    randomHex: () => hex(crypto.getRandomValues(new Uint8Array(16))),
    ...(waitUntil ? { waitUntil } : {}),
  };
}
