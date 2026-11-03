import { describe, expect, it } from 'vitest';
import { CfError, D1NotFoundError, UUID_RE, call, callWithInfo, cfFromEnv, createD1, d1IdByName, cliExitCode, d1IdExitCode, d1IdMayPrint, parseCli, d1Query, maskApiIds, permissionOf, type Cf } from './cf-api.ts';
import { fakeCf } from './fake-cf.ts';

describe('permissionOf', () => {
  it.each([
    [403, [10000], 'denied'], [401, [], 'denied'], [400, [10000], 'denied'], [400, [6003], 'denied'],
    [404, [7003], 'unknown'], [404, [1001], 'allowed'], [400, [1001], 'allowed'], [409, [], 'allowed'], [422, [], 'allowed'],
    [500, [], 'unknown'], [429, [], 'unknown'], [408, [], 'unknown'], [0, [], 'unknown'],
  ] as const)('HTTP %i with codes %j is %s', (status, codes, want) => {
    expect(permissionOf(new CfError(status, [...codes], 'x'))).toBe(want);
  });
  it('calls anything that is not an API answer unknown', () => expect(permissionOf(new Error('network'))).toBe('unknown'));
});

describe('maskApiIds', () => {
  it('masks UUIDs and 32- or 64-hex ids, and leaves words alone', () => {
    expect(maskApiIds('db 0123abcd-0000-4000-8000-0123456789ab acct 0123456789abcdef0123456789abcdef aud ' + 'a'.repeat(64) + ' ok'))
      .toBe('db <id> acct <id> aud <id> ok');
  });
});

const UUID = '0123abcd-0000-4000-8000-0123456789ab';
const mk = (f: (url: string, init?: RequestInit) => Response | Promise<Response>): Cf =>
  ({ token: 'tok', account: 'acct', fetch: (async (u: string | URL, i?: RequestInit) => f(String(u), i)) as typeof fetch });

describe('call', () => {
  it('turns a non-JSON 502 into a CfError(502)', async () => {
    const e = (await call(mk(() => new Response('<html>', { status: 502 })), 'GET', '/x').catch((x: unknown) => x)) as CfError;
    expect(e).toBeInstanceOf(CfError);
    expect(e.status).toBe(502);
  });
  it('treats 200 with success:false as a CfError', async () => {
    const e = (await call(mk(() => new Response(JSON.stringify({ success: false, errors: [{ code: 1001 }] }), { status: 200 })), 'GET', '/x').catch((x: unknown) => x)) as CfError;
    expect(e).toBeInstanceOf(CfError);
    expect(e.codes).toEqual([1001]);
  });
  it('sends the bearer token', async () => {
    let auth = '';
    await call(mk((_u, i) => { auth = (i?.headers as Record<string, string>).Authorization; return new Response(JSON.stringify({ success: true, result: 1 })); }), 'GET', '/x');
    expect(auth).toBe('Bearer tok');
  });
  it('masks ids in the path of a failure message', async () => {
    const e = (await call(mk(() => new Response('{}', { status: 404 })), 'GET', `/d1/${UUID}`).catch((x: unknown) => x)) as CfError;
    expect(e.message).toContain('<id>');
    expect(e.message).not.toContain(UUID);
  });
  it('wraps a thrown network error as a masked CfError(0), which is unknown', async () => {
    const e = (await call(mk(() => { throw new Error(`boom ${UUID}`); }), 'GET', '/x').catch((x: unknown) => x)) as CfError;
    expect(e).toBeInstanceOf(CfError);
    expect(e.status).toBe(0);
    expect(e.message).toContain('<id>');
    expect(e.message).not.toContain(UUID);
    expect(permissionOf(e)).toBe('unknown');
  });
});

describe('cfFromEnv', () => {
  it('throws without the two variables', () => expect(() => cfFromEnv({})).toThrow(/op run/));
  it('reads them', () => expect(cfFromEnv({ CLOUDFLARE_API_TOKEN: ' t ', CLOUDFLARE_ACCOUNT_ID: 'a' })).toEqual({ token: 't', account: 'a' }));
});

describe('callWithInfo', () => {
  it('returns the result with its result_info', async () => {
    const cf = mk(() => new Response(JSON.stringify({ success: true, result: [1], result_info: { total_count: 1 } })));
    expect(await callWithInfo(cf, 'GET', '/x')).toEqual({ result: [1], info: { total_count: 1 } });
    expect(await callWithInfo(mk(() => new Response(JSON.stringify({ success: true, result: 2 }))), 'GET', '/x')).toEqual({ result: 2, info: undefined });
  });
});

describe('D1 over the API', () => {
  it('finds a database by its exact name, and refuses none or many', async () => {
    const f = fakeCf();
    expect(await d1IdByName(f.cf, 'onewishdubplate-room-staging')).toMatch(/^[0-9a-f-]{36}$/);
    await expect(d1IdByName(f.cf, 'nope')).rejects.toThrow(/0 found/);
  });
  it('tells a missing database (exit 3) from any other failure (exit 1)', async () => {
    const f = fakeCf();
    const missing = await d1IdByName(f.cf, 'nope').catch((e) => e);
    expect(missing).toBeInstanceOf(D1NotFoundError);
    expect(d1IdExitCode(missing)).toBe(3);
    f.fail['GET /d1/database'] = 500;
    const failed = await d1IdByName(f.cf, 'onewishdubplate-room').catch((e) => e);
    expect(failed).toBeInstanceOf(CfError);
    expect(d1IdExitCode(failed)).toBe(1);
    expect(d1IdExitCode(new Error('x'))).toBe(1);
  });
  it('refuses an id that is not a UUID, and several databases of one name', async () => {
    const reply = (result: unknown) => mk(() => new Response(JSON.stringify({ success: true, result })));
    await expect(d1IdByName(reply([{ uuid: 'not-a-uuid', name: 'a' }]), 'a')).rejects.toThrow(/not a UUID/);
    await expect(d1IdByName(reply([{ name: 'a' }]), 'a')).rejects.toThrow(/not a UUID/);
    const id = '11111111-1111-4111-8111-111111111111';
    const two = await d1IdByName(reply([{ uuid: id, name: 'a' }, { uuid: id, name: 'a' }]), 'a').catch((e) => e);
    expect(d1IdExitCode(two)).toBe(1);
    expect(await d1IdByName(reply([{ uuid: id.toUpperCase(), name: 'a' }]), 'a')).toBe(id.toUpperCase());
    expect(UUID_RE.test(id)).toBe(true);
  });
  it('runs a query with parameters and returns its rows', async () => {
    const f = fakeCf();
    const id = await d1IdByName(f.cf, 'onewishdubplate-room-staging');
    // The room's tables come with D2's migration; this checks the query path with a scratch table.
    f.db['onewishdubplate-room-staging'].exec('CREATE TABLE scratch (name TEXT)');
    await d1Query(f.cf, id, 'INSERT INTO scratch (name) VALUES (?1) RETURNING name', ['a']);
    expect(await d1Query(f.cf, id, 'SELECT name FROM scratch')).toEqual([{ name: 'a' }]);
  });
  it('creates a database by name', async () => {
    const f = fakeCf();
    await createD1(f.cf, 'onewishdubplate-room-staging');
    expect(f.calls).toContain('POST /d1/database');
  });
});

describe('d1-id', () => {
  it('decides the exit code from the command, wherever --print sits', () => {
    for (const argv of [['d1-id', 'x'], ['--print', 'd1-id', 'x'], ['d1-id', '--print', 'x'], ['d1-id', 'x', '--print']]) {
      const { cmd, name, rest, print } = parseCli(argv);
      expect([cmd, name, rest, print]).toEqual(['d1-id', 'x', [], argv.includes('--print')]);
      expect(cliExitCode(cmd, new D1NotFoundError('none'))).toBe(3);
      expect(cliExitCode(cmd, new Error('other'))).toBe(1);
    }
    expect(cliExitCode('d1-create', new D1NotFoundError('none'))).toBe(1);
    expect(cliExitCode(undefined, new Error('x'))).toBe(1);
  });
  it('prints an id only into a pipe, or to a terminal with --print', () => {
    expect(d1IdMayPrint(undefined, false)).toBe(true);
    expect(d1IdMayPrint(true, false)).toBe(false);
    expect(d1IdMayPrint(true, true)).toBe(true);
  });
});
