import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RoomEnv, Viewer } from './gate';
import { ROOM_HEADERS } from './headers';
import { roomMiddleware, type RoomContext, type RoomDeps } from './middleware';
import { notFoundApi, roomRouteKind } from './routes';

const NOW = Date.UTC(2026, 10, 1, 12);
const S = Math.floor(NOW / 1000);
const TEAM = 'unit-test.cloudflareaccess.com';
const AUD = 'a'.repeat(64);
const HOST = 'https://staging-onewishdubplate.studionephele.com';
let key: CryptoKey;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  key = pair.privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' }] });
});
afterEach(() => vi.restoreAllMocks());

const token = () =>
  new SignJWT({ type: 'app', email: 'viewer@example.com' }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://${TEAM}`).setAudience(AUD).setIssuedAt(S).setNotBefore(S).setExpirationTime(S + 3600).sign(key);

const deps = (): RoomDeps => ({
  env: { TEAM_DOMAIN: TEAM, POLICY_AUD: AUD, OWD_EMAIL_SALT: 'unit-test-salt-0123456789' } as RoomEnv, keys: () => keys, now: () => NOW,
});

function ctx(routePattern: string, o: { prerendered?: boolean; token?: string; method?: string; headers?: Record<string, string> } = {}): RoomContext & { locals: { room?: Viewer } } {
  const url = new URL(routePattern.replace(/\[.*?\]/g, 'x'), HOST);
  const headers = new Headers(o.headers);
  if (o.token) headers.set('cf-access-jwt-assertion', o.token);
  return { isPrerendered: o.prerendered ?? false, routePattern, url, request: new Request(url, { method: o.method ?? 'GET', headers }), locals: {} };
}

const page = () => new Response('<p>page</p>', { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=60' } });
const hasRoomHeaders = (res: Response) => Object.entries(ROOM_HEADERS).every(([k, v]) => res.headers.get(k) === v);

describe('roomRouteKind', () => {
  it.each([
    ['/room', 'page'], ['/room/[doc]', 'page'], ['/room/anything/else', 'page'],
    ['/api', 'api'], ['/api/whoami', 'api'], ['/api/task/[id]', 'api'],
    ['/', undefined], ['/roomy', undefined], ['/apiary', undefined], ['/work/[slug]', undefined],
  ])('%s → %s', (pattern, kind) => expect(roomRouteKind(pattern)).toBe(kind));
});

describe('roomMiddleware', () => {
  it('the prerendered replay goes straight to next(), with no room headers', async () => {
    const next = vi.fn(async () => page());
    const res = await roomMiddleware(ctx('/', { prerendered: true }), next, deps());
    expect(next).toHaveBeenCalledOnce();
    expect(hasRoomHeaders(res)).toBe(false);
  });

  it.each(['/room', '/room/[doc]', '/api/whoami'])('a prerendered room route (%s) fails the build', async (pattern) => {
    const next = vi.fn(async () => page());
    await expect(roomMiddleware(ctx(pattern, { prerendered: true }), next, deps())).rejects.toThrow(`room route ${pattern} must not be prerendered`);
    expect(next).not.toHaveBeenCalled();
  });

  it("an on-demand route that is not the room's gets next()'s response untouched", async () => {
    const mine = page();
    const res = await roomMiddleware(ctx('/other'), async () => mine, deps());
    expect(res).toBe(mine);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
  });

  it('a room route that passes: locals.room holds the hash only and the page leaves with the room headers', async () => {
    const c = ctx('/room', { token: await token() });
    let seen: Viewer | undefined;
    const res = await roomMiddleware(c, async () => ((seen = c.locals.room), page()), deps());
    expect(Object.keys(seen ?? {})).toEqual(['emailHash']);
    expect(seen?.emailHash).toMatch(/^[0-9a-f]{64}$/);
    expect(res.status).toBe(200);
    expect(hasRoomHeaders(res)).toBe(true);
  });

  it('/room with no token: the invitees page, with the room headers, and next() never runs', async () => {
    const next = vi.fn(async () => page());
    const c = ctx('/room');
    const res = await roomMiddleware(c, next, deps());
    expect(res.status).toBe(401);
    expect(await res.text()).toContain('This room is for invitees');
    expect(hasRoomHeaders(res)).toBe(true);
    expect(next).not.toHaveBeenCalled();
    expect(c.locals.room).toBeUndefined();
  });

  it('/api with no token: 401 JSON, with the room headers', async () => {
    const next = vi.fn(async () => page());
    const res = await roomMiddleware(ctx('/api/whoami'), next, deps());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: 'unauthorised' });
    expect(hasRoomHeaders(res)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('an unknown /api path is gated: 401 without a token, a JSON 404 with one, both with the room headers', async () => {
    expect(roomRouteKind('/api/[...rest]')).toBe('api');
    const next = vi.fn(async () => notFoundApi());
    const bare = await roomMiddleware(ctx('/api/[...rest]'), next, deps());
    expect(bare.status).toBe(401);
    expect(next).not.toHaveBeenCalled();
    const res = await roomMiddleware(ctx('/api/[...rest]', { token: await token() }), next, deps());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: 'not_found' });
    expect(hasRoomHeaders(res)).toBe(true);
  });

  it('an api POST with a good token but no Origin: 403, and next() never runs', async () => {
    const next = vi.fn(async () => page());
    const res = await roomMiddleware(ctx('/api/whoami', { token: await token(), method: 'POST' }), next, deps());
    expect(res.status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['/api/reading', '/api/take', '/api/leave'])('the wish path POST %s without this Origin: 403, and next() never runs', async (route) => {
    for (const headers of [{}, { origin: 'https://evil.example' }, { origin: HOST, 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) {
      const next = vi.fn(async () => Response.json({ ok: true }));
      const res = await roomMiddleware(ctx(route, { token: await token(), method: 'POST', headers }), next, deps());
      expect(res.status).toBe(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('an api POST from this host passes', async () => {
    const next = vi.fn(async () => Response.json({ ok: true }));
    const res = await roomMiddleware(ctx('/api/whoami', { token: await token(), method: 'POST', headers: { origin: HOST } }), next, deps());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('a page that throws: a bare 500 with the room headers, logged by error name only', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await roomMiddleware(ctx('/room', { token: await token() }), async () => { throw new TypeError('viewer@example.com broke it'); }, deps());
    expect(res.status).toBe(500);
    expect(await res.text()).toBe('Error');
    expect(hasRoomHeaders(res)).toBe(true);
    expect(error).toHaveBeenCalledWith('room render failed', 'TypeError');
  });

  it('an api route that throws: a JSON 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await roomMiddleware(ctx('/api/whoami', { token: await token() }), async () => { throw new TypeError('x'); }, deps());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: 'error' });
  });
});
