import { errors, type JWTVerifyGetKey } from 'jose';
import { accessConfig, AccessTokenError, verifyAccess, type AccessConfig } from './access';
import type { D1Like } from './d1';
import { emailHash, MIN_SALT_LENGTH } from './identity';
import { sameOrigin } from './origin';
import type { RouteKind } from './routes';

export interface RoomEnv {
  TEAM_DOMAIN?: unknown;
  POLICY_AUD?: unknown;
  OWD_EMAIL_SALT?: unknown;
  /** The room's D1 binding. */
  DB?: D1Like;
  /** Caps, as strings in the Worker's vars (db.ts capsFromEnv reads them): readings per visitor and in all, credits a day and a month, arbiter calls a day. */
  OWD_CAP_READINGS_VISITOR?: unknown;
  OWD_CAP_READINGS_ALL?: unknown;
  OWD_CAP_CREDITS_DAY?: unknown;
  OWD_CAP_CREDITS_MONTH?: unknown;
  OWD_CAP_CALLS_DAY?: unknown;
  /** The kill switch (a var): the wish path runs only when it is "1". */
  OWD_ROOM_OPEN?: unknown;
  /** The R2 binding for the start frame and the visitors' drafts (bucket stilldrawn-media). */
  MEDIA?: unknown;
  /** Where this stage writes the drafts in that bucket (prefix.ts): onewishdubplate/room/ or onewishdubplate/room-staging/. */
  OWD_ROOM_PREFIX?: unknown;
  /** Worker secrets, read from the env at run time only (never import.meta.env): the two API keys and the banned list,
   *  one pattern per line. */
  ANTHROPIC_API_KEY?: unknown;
  RUNWAYML_API_SECRET?: unknown;
  OWD_BANNED?: unknown;
  [k: string]: unknown;
}
export interface GateInput {
  kind: RouteKind;
  request: Request;
  url: URL;
  env: RoomEnv;
  now: number;
  keys: (cfg: AccessConfig) => JWTVerifyGetKey;
}
/** Who passed: the keyed hash of their email, and nothing else. */
export interface Viewer { emailHash: string }
export type GateResult = { pass: true; viewer: Viewer } | { pass: false; response: Response };

/** Longer than any Access token; refused before it is parsed. */
export const MAX_TOKEN_LENGTH = 16_384;

/** jose's errors that mean the token itself is bad (401). Anything else thrown while verifying, such as keys that
 *  cannot load or a certs fetch that times out, is the room's fault (503). */
const TOKEN_FAULTS = [
  errors.JWTExpired, errors.JWTClaimValidationFailed, errors.JWSSignatureVerificationFailed, errors.JWSInvalid, errors.JWTInvalid,
  errors.JOSEAlgNotAllowed, errors.JOSENotSupported, errors.JWKSNoMatchingKey, errors.JWKSMultipleMatchingKeys,
] as const;
const tokenFault = (err: unknown): boolean => err instanceof AccessTokenError || TOKEN_FAULTS.some((E) => err instanceof E);

/** Logs which step refused and the error's name: never the token, the email or the message (which can quote a claim). */
const warn = (step: string, err: unknown) => console.warn('room gate', step, (err as Error | undefined)?.name);

const json = (status: number, error: string): Response =>
  new Response(JSON.stringify({ ok: false, error }), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const PAGE = (title: string, line: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main><p>${line}</p></main></body></html>`;
const page = (status: number, title: string, line: string): Response =>
  new Response(PAGE(title, line), { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

/** A refusal in the shape the route kind answers with: JSON for the api, a plain page for the room. */
function stop(kind: RouteKind, status: 401 | 403 | 503): GateResult {
  if (kind === 'api') return { pass: false, response: json(status, { 401: 'unauthorised', 403: 'forbidden', 503: 'unavailable' }[status]) };
  if (status === 401) return { pass: false, response: page(401, 'The room', 'This room is for invitees.') };
  return { pass: false, response: page(status, 'The room', status === 403 ? 'Forbidden.' : 'The room is unavailable.') };
}

/** The room's gate, failing closed at every step: no token, an oversized one or a bad one → 401 (possible only if
 *  Access was bypassed); missing config, a missing or short salt, or keys that cannot load → 503. Past that, a state
 *  changing call (an api POST or the room page's form post) must come from this host (sameOrigin) or it is a 403. */
export async function gate(i: GateInput): Promise<GateResult> {
  const token = i.request.headers.get('cf-access-jwt-assertion');
  if (!token) return stop(i.kind, 401);
  if (token.length > MAX_TOKEN_LENGTH) return stop(i.kind, 401);
  const cfg = accessConfig(i.env);
  const salt = i.env.OWD_EMAIL_SALT;
  if (!cfg || typeof salt !== 'string' || salt.length < MIN_SALT_LENGTH) return stop(i.kind, 503);
  let email: string;
  try {
    email = await verifyAccess(token, cfg, i.keys(cfg), i.now);
  } catch (err) {
    warn('verify', err);
    return stop(i.kind, tokenFault(err) ? 401 : 503);
  }
  // Every method but GET and HEAD, so a PUT or DELETE added later is covered without a change here. The room page takes the
  // form posts of its no-script path, so it holds to the same rule as the api: a state change comes from this host.
  if (i.request.method !== 'GET' && i.request.method !== 'HEAD' && !sameOrigin(i.request, i.url)) return stop(i.kind, 403);
  return { pass: true, viewer: { emailHash: await emailHash(salt, email) } };
}
