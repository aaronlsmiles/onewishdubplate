// The Cloudflare API calls made by the stage tools (D1 lookup, create and query). The token and
// the account id come from the environment (op run); nothing here prints either, and every message masks ids.
// fetch is injectable, so tests run against fakes and never touch the network.
import { isMain } from './is-main.ts';

export interface Cf { token: string; account: string; fetch?: typeof fetch }

const API = 'https://api.cloudflare.com/client/v4';
const IDS = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b[0-9a-f]{32}(?:[0-9a-f]{32})?\b/gi;
/** UUIDs and 32- or 64-hex ids (account, D1, list, AUD) become <id>. */
export const maskApiIds = (s: string): string => s.replace(IDS, '<id>');

export class CfError extends Error {
  // Plain fields, not parameter properties: Node runs tools/ in strip-only mode, which refuses those.
  readonly status: number;
  readonly codes: number[];
  constructor(status: number, codes: number[], message: string) {
    super(message);
    this.status = status;
    this.codes = codes;
  }
}

export function cfFromEnv(env: NodeJS.ProcessEnv = process.env): Cf {
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!token || !account) throw new Error('run under op run: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are not set');
  return { token, account };
}

/** A list answer's paging block, as the API sends it beside the result. */
export interface ResultInfo { page?: unknown; per_page?: unknown; count?: unknown; total_count?: unknown }

type CfBody = { success?: boolean; result?: unknown; result_info?: ResultInfo; errors?: { code?: unknown }[] };

export async function call<T>(cf: Cf, method: string, path: string, body?: unknown): Promise<T> {
  return (await callWithInfo<T>(cf, method, path, body)).result;
}

/** call, with the answer's result_info too (undefined when the API sent none): a list endpoint says there how many
 *  items exist, which per_page alone does not promise to return. */
export async function callWithInfo<T>(cf: Cf, method: string, path: string, body?: unknown): Promise<{ result: T; info: ResultInfo | undefined }> {
  const fail = (e: unknown) =>
    new CfError(0, [], maskApiIds(`${method} ${path.split('?')[0]} failed: ${String((e as Error)?.message ?? e)}`));
  let res: Response;
  let json: CfBody | null = null;
  try {
    res = await (cf.fetch ?? fetch)(`${API}/accounts/${cf.account}${path}`, {
      method,
      headers: { Authorization: `Bearer ${cf.token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw fail(e);
  }
  try {
    json = (await res.json()) as CfBody;
  } catch {
    json = null;
  }
  if (!res.ok || json?.success !== true) {
    const codes = (json?.errors ?? []).map((e) => Number(e.code)).filter(Number.isFinite);
    const what = `${method} ${path.split('?')[0]} failed: HTTP ${res.status}${codes.length ? ` (codes ${codes.join(', ')})` : ''}`;
    throw new CfError(res.status, codes, maskApiIds(what));
  }
  const info = json.result_info !== null && typeof json.result_info === 'object' ? json.result_info : undefined;
  return { result: json.result as T, info };
}

/** What a refusal says about the token. denied: 401, 403 or an auth code (10000, 9109, 6003, 6111). allowed: 400, 404,
 *  409 or 422 for the request's content (no auth code, and not a routing 7000/7003). Anything else (routing, 408, 429,
 *  5xx, network) is unknown. */
export function permissionOf(e: unknown): 'denied' | 'allowed' | 'unknown' {
  if (!(e instanceof CfError)) return 'unknown';
  if (e.status === 401 || e.status === 403 || e.codes.some((c) => [10000, 9109, 6003, 6111].includes(c))) return 'denied';
  if (e.codes.some((c) => c === 7000 || c === 7003)) return 'unknown';
  return [400, 404, 409, 422].includes(e.status) ? 'allowed' : 'unknown';
}

// D1 databases by name (F5 call 57).
export interface D1Info { uuid: string; name: string }
export const listD1 = (cf: Cf, name: string) => call<D1Info[]>(cf, 'GET', `/d1/database?name=${encodeURIComponent(name)}`);

/** A D1 database id is a UUID; anything else from the API is refused. */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** No database has this name (as opposed to a failed lookup). `d1-id` exits 3 for it, so a caller can tell the two apart. */
export class D1NotFoundError extends Error {}
export const D1_NOT_FOUND_EXIT = 3;
/** The exit code `d1-id` ends with for a failure: 3 when the database was not found, 1 for anything else. */
export const d1IdExitCode = (e: unknown): number => (e instanceof D1NotFoundError ? D1_NOT_FOUND_EXIT : 1);

/** A D1 database's id by its exact name: looked up when needed, never stored (F5 call 57). */
export async function d1IdByName(cf: Cf, name: string): Promise<string> {
  const hit = ((await listD1(cf, name)) ?? []).filter((d) => d.name === name);
  if (hit.length === 0) throw new D1NotFoundError(`D1 database "${name}": 0 found (create it with tools/d1-migrate.sh <stage> --create)`);
  if (hit.length > 1) throw new Error(`D1 database "${name}": ${hit.length} found; keep one`);
  const uuid = hit[0]?.uuid;
  if (typeof uuid !== 'string' || !UUID_RE.test(uuid)) throw new Error(`D1 database "${name}": the API returned an id that is not a UUID`);
  return uuid;
}

/** Creates a D1 database (read replication stays off). */
export const createD1 = (cf: Cf, name: string) => call<D1Info>(cf, 'POST', '/d1/database', { name });

/** One SQL statement against a D1 database over the API; its rows. */
export async function d1Query<T = Record<string, unknown>>(cf: Cf, id: string, sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await call<{ results?: T[]; success?: boolean }[]>(cf, 'POST', `/d1/database/${id}/query`, { sql, params });
  if (!Array.isArray(r) || r.some((x) => x.success === false)) throw new Error('D1 query failed');
  return r[0]?.results ?? [];
}

/** d1-id is for capturing ($(...)), so it prints an id to a terminal only when asked with --print. */
export const d1IdMayPrint = (stdoutIsTTY: boolean | undefined, print: boolean): boolean => !stdoutIsTTY || print;

// node tools/cf-api.ts d1-id <name> [--print]  prints the id for a caller to capture (tools/stage.sh never echoes it);
//                                             prints an id only when stdout is not a terminal, or with --print.
//                                             Exit 0 found, 3 no such database, 1 any other failure.
// node tools/cf-api.ts d1-create <name>        creates the database, prints no id
/** The command line without --print: which command, its name argument, anything left over. */
export function parseCli(args: string[]): { print: boolean; cmd?: string | undefined; name?: string | undefined; rest: string[] } {
  const [cmd, name, ...rest] = args.filter((a) => a !== '--print');
  return { print: args.includes('--print'), cmd, name, rest };
}
/** The exit code for a failure of `cmd`: d1-id tells a missing database (3) from any other failure (1). */
export const cliExitCode = (cmd: string | undefined, e: unknown): number => (cmd === 'd1-id' ? d1IdExitCode(e) : 1);

if (isMain(import.meta.url)) {
  const { print, cmd, name, rest } = parseCli(process.argv.slice(2));
  try {
    if (rest.length || (print && cmd !== 'd1-id')) throw new Error('usage: node tools/cf-api.ts d1-id <name> [--print] | d1-create <name>');
    if (cmd === 'd1-id' && !d1IdMayPrint(process.stdout.isTTY, print)) {
      console.error('d1-id prints an id: capture it with $(...), or pass --print to show it on this terminal');
      process.exit(2);
    }
    const cf = cfFromEnv();
    if (cmd === 'd1-id' && name) process.stdout.write(`${await d1IdByName(cf, name)}\n`);
    else if (cmd === 'd1-create' && name) {
      await createD1(cf, name);
      console.log(`created D1 database ${name}`);
    } else {
      console.error('usage: node tools/cf-api.ts d1-id|d1-create <name>');
      process.exit(2);
    }
  } catch (e) {
    console.error(maskApiIds((e as Error).message));
    process.exit(cliExitCode(cmd, e));
  }
}
