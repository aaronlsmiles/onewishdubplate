import { createLocalJWKSet, errors, exportJWK, generateKeyPair, importJWK, SignJWT, UnsecuredJWT, type JWTVerifyGetKey } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { accessConfig, normAccessEmail } from './access';
import { gate, type GateInput, type GateResult, type RoomEnv } from './gate';
import { emailHash } from './identity';
import type { RouteKind } from './routes';

const NOW = Date.UTC(2026, 10, 1, 12);
const S = Math.floor(NOW / 1000);
const TEAM = 'unit-test.cloudflareaccess.com';
const ISS = `https://${TEAM}`;
const AUD = 'a'.repeat(64);
const SALT = 'unit-test-salt-0123456789';
const HOST = 'https://staging-onewishdubplate.studionephele.com';
let key: CryptoKey;
let other: CryptoKey;
let keys: JWTVerifyGetKey;
/** One trusted RSA key (kid k2, its JWK with no alg) as RS256, RS512 and PS256 signers, so a token in another RSA
 *  algorithm carries a valid signature from a trusted key and only the RS256 pin can refuse it. */
const flex: Record<'RS256' | 'RS512' | 'PS256', CryptoKey> = {} as never;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  key = pair.privateKey;
  other = (await generateKeyPair('RS256')).privateKey;
  const f = await generateKeyPair('RS256', { extractable: true });
  const fpriv = await exportJWK(f.privateKey);
  for (const alg of ['RS256', 'RS512', 'PS256'] as const) flex[alg] = (await importJWK(fpriv, alg)) as CryptoKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }, { ...(await exportJWK(f.publicKey)), kid: 'k2' }] });
});

// The gate logs each refusal's error name; keep the run quiet, and let tests read what was logged.
afterEach(() => vi.restoreAllMocks());
const quiet = () => ({ warn: vi.spyOn(console, 'warn').mockImplementation(() => {}) });

interface Tok {
  email?: unknown; type?: unknown; iss?: string; aud?: string | string[]; exp?: number | null; iat?: number | null; nbf?: number;
  key?: CryptoKey; alg?: string; kid?: string; extra?: Record<string, unknown>;
}
async function token(o: Tok = {}): Promise<string> {
  const claims: Record<string, unknown> = { ...o.extra, type: 'type' in o ? o.type : 'app', email: 'email' in o ? o.email : 'Viewer@Example.com' };
  const jwt = new SignJWT(claims).setProtectedHeader({ alg: o.alg ?? 'RS256', kid: o.kid ?? 'k1' }).setIssuer(o.iss ?? ISS)
    .setAudience(Array.isArray(o.aud) ? o.aud : [o.aud ?? AUD]).setNotBefore(o.nbf ?? S);
  if (o.iat !== null) jwt.setIssuedAt(o.iat ?? S);
  if (o.exp !== null) jwt.setExpirationTime(o.exp ?? S + 3600);
  return jwt.sign(o.key ?? key);
}

interface RunOpts { path?: string; method?: string; env?: Record<string, unknown>; headers?: Record<string, string>; keys?: () => JWTVerifyGetKey }
async function run(kind: RouteKind, tok: string | null, o: RunOpts = {}): Promise<GateResult> {
  const url = new URL(o.path ?? (kind === 'api' ? '/api/whoami' : '/room'), HOST);
  const headers = new Headers(o.headers);
  if (tok) headers.set('cf-access-jwt-assertion', tok);
  const input: GateInput = {
    kind, url, now: NOW, request: new Request(url, { method: o.method ?? 'GET', headers }), keys: o.keys ?? (() => keys),
    env: { TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, OWD_EMAIL_SALT: SALT, ...o.env } as RoomEnv,
  };
  return gate(input);
}
const status = (r: GateResult) => (r.pass ? 200 : r.response.status);
const SAME = { origin: HOST };

describe('accessConfig', () => {
  it('derives the issuer and the certs URL from the team domain', () => {
    expect(accessConfig({ TEAM_DOMAIN: TEAM, POLICY_AUD: AUD })).toEqual({ issuer: ISS, audience: AUD, certsUrl: `${ISS}/cdn-cgi/access/certs` });
  });
  it.each([
    [{ TEAM_DOMAIN: 'onewishdubplate.studionephele.com', POLICY_AUD: AUD }], [{ TEAM_DOMAIN: 'x.cloudflareaccess.com.evil.example', POLICY_AUD: AUD }],
    [{ TEAM_DOMAIN: `https://${TEAM}`, POLICY_AUD: AUD }], [{ TEAM_DOMAIN: TEAM, POLICY_AUD: 'abc' }], [{ TEAM_DOMAIN: TEAM }], [{}],
    [{ TEAM_DOMAIN: 42, POLICY_AUD: AUD }],
  ])('refuses %j', (env) => expect(accessConfig(env)).toBeNull());
});

describe('gate: the token', () => {
  it('no token: 401 JSON on the api, the invitees page on the room', async () => {
    const api = await run('api', null);
    expect(api.pass).toBe(false);
    if (!api.pass) {
      expect(api.response.status).toBe(401);
      expect(await api.response.json()).toEqual({ ok: false, error: 'unauthorised' });
    }
    const room = await run('page', null);
    expect(room.pass).toBe(false);
    if (!room.pass) {
      expect(room.response.status).toBe(401);
      expect(room.response.headers.get('content-type')).toMatch(/text\/html/);
      expect(await room.response.text()).toContain('This room is for invitees');
    }
  });

  const forged: [string, () => Promise<string>][] = [
    ['signed by another key (a forged token)', () => token({ key: other })],
    ['for another audience (the other stage)', () => token({ aud: 'b'.repeat(64) })],
    ['from another issuer', () => token({ iss: 'https://evil.cloudflareaccess.com' })],
    ['expired beyond the 30 s tolerance', () => token({ exp: S - 60 })],
    ['not valid yet', () => token({ nbf: S + 120 })],
    ['not an application token', () => token({ type: 'org' })],
    ['with no type', () => token({ type: undefined })],
    ['with no email (a service token)', () => token({ email: undefined, extra: { common_name: 'svc.access' } })],
    ['with an email that is not one', () => token({ email: 'nobody' })],
    ['signed HS256', () => new SignJWT({ email: 'viewer@example.com', type: 'app' }).setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuer(ISS).setAudience(AUD).setIssuedAt(S).setExpirationTime(S + 3600).sign(new TextEncoder().encode('s'.repeat(32)))],
    ['unsigned (alg none)', async () => new UnsecuredJWT({ email: 'viewer@example.com', type: 'app' })
      .setIssuer(ISS).setAudience(AUD).setIssuedAt(S).setExpirationTime(S + 3600).encode()],
    ['garbage', async () => 'not.a.token'],
    ['signed RS512 by a trusted key', () => token({ alg: 'RS512', kid: 'k2', key: flex.RS512 })],
    ['signed PS256 by a trusted key', () => token({ alg: 'PS256', kid: 'k2', key: flex.PS256 })],
    ['with an unknown kid', () => token({ kid: 'k9' })],
    ['with no exp', () => token({ exp: null })],
    ['with no iat', () => token({ iat: null })],
    ['of 20 KB', () => token({ extra: { pad: 'x'.repeat(20_000) } })],
  ];
  it.each(forged)('%s: 401', async (_name, make) => {
    quiet();
    const tok = await make();
    expect(status(await run('api', tok))).toBe(401);
    expect(status(await run('page', tok))).toBe(401);
  });
  it('the trusted key that signs RS512 and PS256 above passes as RS256 (so only the algorithm pin refused them)', async () => {
    expect(status(await run('api', await token({ kid: 'k2', key: flex.RS256 })))).toBe(200);
  });
  it('an audience list that holds ours passes', async () => {
    expect(status(await run('api', await token({ aud: [AUD, 'other'] })))).toBe(200);
  });
  it('logs the refusal by error name only, never the token or the email', async () => {
    const { warn } = quiet();
    const tok = await token({ key: other });
    await run('api', tok);
    expect(warn).toHaveBeenCalledWith('room gate', 'verify', 'JWSSignatureVerificationFailed');
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(tok);
    expect(logged.toLowerCase()).not.toContain('viewer@example.com');
  });
  it('a token expired 10 s ago still passes (30 s clock tolerance)', async () => {
    expect(status(await run('api', await token({ exp: S - 10 })))).toBe(200);
  });
  it('the email comes from the token, never from the header Access also sends', async () => {
    const r = await run('api', await token({ email: 'stranger@example.com' }), { headers: { 'cf-access-authenticated-user-email': 'viewer@example.com' } });
    expect(r.pass && r.viewer.emailHash).toBe(await emailHash(SALT, 'stranger@example.com'));
  });
  it('keys that cannot load: 503 (our fault, not the token\'s)', async () => {
    quiet();
    expect(status(await run('api', await token(), { keys: () => { throw new Error('no keys'); } }))).toBe(503);
  });
  it('a certs fetch that times out: 503', async () => {
    quiet();
    const timeout: JWTVerifyGetKey = async () => { throw new errors.JWKSTimeout(); };
    expect(status(await run('api', await token(), { keys: () => timeout }))).toBe(503);
  });
  it('normAccessEmail trims only ASCII whitespace and lowercases only A-Z', () => {
    expect(normAccessEmail('  Viewer@Example.COM ')).toBe('viewer@example.com');
    expect(normAccessEmail('viewer@example.com ')).toBe('viewer@example.com ');
    expect(normAccessEmail('Kate@Example.com')).toBe('Kate@example.com');
  });
  // A token email with a control character, two @, a no-break space or over 254 characters is refused as a token fault.
  it.each([
    ['a trailing no-break space', 'viewer@example.com '],
    ['an ESC character', 'viewer\u001b@example.com'],
    ['two @', 'viewer@x@example.com'],
    ['255 characters', `${'v'.repeat(243)}@example.com`],
  ])('an email with %s: 401', async (_n, email) => {
    quiet();
    expect(status(await run('api', await token({ email })))).toBe(401);
  });
  it('an email of 254 characters passes', async () => {
    expect(status(await run('api', await token({ email: `${'v'.repeat(242)}@example.com` })))).toBe(200);
  });
});

describe('gate: the origin of a state-changing call', () => {
  it('a POST with no Origin: 403', async () => {
    expect(status(await run('api', await token(), { method: 'POST' }))).toBe(403);
  });
  it.each([
    ['another origin', { origin: 'https://evil.example' }],
    ['the other stage', { origin: 'https://onewishdubplate.studionephele.com' }],
    ['a same-site (not same-origin) fetch', { origin: HOST, 'sec-fetch-site': 'same-site' }],
    ['origin null', { origin: 'null' }],
  ])('a POST from %s: 403', async (_n, headers) => {
    expect(status(await run('api', await token(), { method: 'POST', headers }))).toBe(403);
  });
  it.each(['PUT', 'PATCH', 'DELETE'])('a %s with no Origin: 403', async (method) => {
    expect(status(await run('api', await token(), { method }))).toBe(403);
  });
  it('a POST from this host passes', async () => {
    expect(status(await run('api', await token(), { method: 'POST', headers: SAME }))).toBe(200);
  });
  // The room page takes the no-script form posts, so it holds to the api's rule: a state change comes from this host.
  it('a POST to the room page with no Origin, or from another origin: 403 as a plain page', async () => {
    const none = await run('page', await token(), { method: 'POST' });
    expect(status(none)).toBe(403);
    expect(status(await run('page', await token(), { method: 'POST', headers: { origin: 'https://evil.example' } }))).toBe(403);
    expect(status(await run('page', await token(), { method: 'POST', headers: { origin: HOST, 'sec-fetch-site': 'cross-site' } }))).toBe(403);
    if (!none.pass) expect(none.response.headers.get('content-type')).toMatch(/text\/html/);
  });
  it('a POST to the room page from this host passes, and a GET needs no Origin', async () => {
    expect(status(await run('page', await token(), { method: 'POST', headers: SAME }))).toBe(200);
    expect(status(await run('page', await token()))).toBe(200);
  });
  it('a bad token is a 401 before the origin is looked at', async () => {
    quiet();
    expect(status(await run('api', await token({ key: other }), { method: 'POST' }))).toBe(401);
  });
  it('a GET needs no Origin', async () => {
    expect(status(await run('api', await token()))).toBe(200);
  });
});

describe('gate: the email hash', () => {
  it('is stable for one email and salt, 64 hex characters', async () => {
    const a = await run('api', await token());
    const b = await run('api', await token());
    expect(a.pass && a.viewer.emailHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.pass && a.viewer.emailHash).toBe(b.pass && b.viewer.emailHash);
  });
  it('ignores the case and padding of the email, as normAccessEmail writes it', async () => {
    const a = await run('api', await token({ email: 'Viewer@Example.com' }));
    const b = await run('api', await token({ email: 'viewer@example.com' }));
    expect(a.pass && a.viewer.emailHash).toBe(b.pass && b.viewer.emailHash);
  });
  it('differs with the salt and with the email', async () => {
    const a = await run('api', await token());
    const b = await run('api', await token(), { env: { OWD_EMAIL_SALT: 'a-different-salt-0123456789' } });
    const c = await run('api', await token({ email: 'other@example.com' }));
    const hashes = [a, b, c].map((r) => (r.pass ? r.viewer.emailHash : ''));
    expect(new Set(hashes).size).toBe(3);
  });
  it('is HMAC-SHA256 with the salt as the key (a known answer)', async () => {
    // HMAC-SHA256(key "key", "The quick brown fox jumps over the lazy dog"), the RFC 4231 style check value.
    expect(await emailHash('key', 'The quick brown fox jumps over the lazy dog')).toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  });
  it('the viewer carries the hash and nothing else; the email is nowhere in the result', async () => {
    const r = await run('api', await token());
    expect(r.pass && Object.keys(r.viewer)).toEqual(['emailHash']);
    expect(JSON.stringify(r).toLowerCase()).not.toContain('viewer@example.com');
  });
});

describe('gate: configuration fails closed', () => {
  it.each([
    ['a team domain that is not Access', { TEAM_DOMAIN: 'onewishdubplate.studionephele.com' }],
    ['no team domain', { TEAM_DOMAIN: undefined }],
    ['a short audience', { POLICY_AUD: 'abc' }],
    ['no salt', { OWD_EMAIL_SALT: undefined }],
    ['a salt that is too short', { OWD_EMAIL_SALT: 'short' }],
    ['a salt that is not a string', { OWD_EMAIL_SALT: 12345 }],
  ])('%s: 503', async (_n, env) => expect(status(await run('api', await token(), { env }))).toBe(503));
});
