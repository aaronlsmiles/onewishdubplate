// Test helper (not a test): a fake Cloudflare API for src/cf-api.ts. D1 queries run on node:sqlite with the room's real
// migrations (web/migrations, read as SQL files: the engine imports no code from web). Never touches the network.
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { D1_NAMES } from '../src/cf-api.ts';
import type { Cf } from '../src/cf-api.ts';

const MIGRATIONS = new URL('../../web/migrations/', import.meta.url);
function migrate(db: DatabaseSync): void {
  for (const n of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(n, MIGRATIONS), 'utf8'));
}

export interface FakeCf {
  cf: Cf;
  /** By database name. */
  db: Record<string, DatabaseSync>;
  calls: string[];
  /** "METHOD /path-prefix" → the status to answer instead (for refusal tests). */
  fail: Record<string, number>;
  /** "METHOD /path-prefix" → the error code a failure carries (default 10000 for a 403, else 7003). */
  failCode: Record<string, number>;
}

/** paramsAsText binds every non-null parameter as String(p), as D1's HTTP query endpoint may. */
export function fakeCf(o: { databases?: string[]; paramsAsText?: boolean } = {}): FakeCf {
  const f: FakeCf = { cf: { token: 'tok', account: 'acct' }, db: {}, calls: [], fail: {}, failCode: {} };
  for (const name of o.databases ?? [D1_NAMES.staging, D1_NAMES.production]) {
    const d = new DatabaseSync(':memory:');
    d.exec('PRAGMA foreign_keys = ON;');
    migrate(d);
    f.db[name] = d;
  }
  const ok = (result: unknown, result_info?: unknown) => new Response(JSON.stringify({ success: true, result, errors: [], ...(result_info ? { result_info } : {}) }), { status: 200 });
  const no = (status: number, code = 7003) => new Response(JSON.stringify({ success: false, result: null, errors: [{ code }] }), { status });
  f.cf.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const m = init?.method ?? 'GET';
    const p = url.pathname.replace(/^\/client\/v4\/accounts\/acct/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    f.calls.push(`${m} ${p}`);
    for (const [k, s] of Object.entries(f.fail)) if (`${m} ${p}`.startsWith(k)) return no(s, f.failCode[k] ?? (s === 403 ? 10000 : 7003));
    if (m === 'GET' && p === '/d1/database') {
      const name = url.searchParams.get('name') ?? '';
      return ok(f.db[name] ? [{ uuid: `0000000${Object.keys(f.db).indexOf(name)}-0000-4000-8000-000000000000`, name }] : []);
    }
    if (m === 'POST' && p === '/d1/database') return ok({ uuid: 'new', name: body.name });
    const q = p.match(/^\/d1\/database\/([^/]+)\/query$/);
    if (m === 'POST' && q) {
      const name = Object.keys(f.db)[Number(q[1]?.[7])] ?? '';
      const params = (body.params ?? []).map((v: unknown) => (o.paramsAsText && v !== null ? String(v) : v));
      const db = f.db[name];
      if (!db) return no(404);
      const rows = db.prepare(body.sql).all(...params).map((r: Record<string, unknown>) => ({ ...r }));
      return ok([{ results: rows, success: true, meta: {} }]);
    }
    return no(404);
  }) as typeof fetch;
  return f;
}
