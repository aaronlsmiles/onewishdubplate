// Filter for wrangler's output: masks every identifier value in the environment as <redacted>.
// wrangler prints its bindings table with var values (TEAM_DOMAIN, POLICY_AUD), so it never reaches a terminal unfiltered.
// Usage: wrangler ... 2>&1 | node tools/mask-ids.ts     (run it where the same env vars are set, i.e. under op run)
import { createInterface } from 'node:readline';
import { identifierValues, idPattern } from './ids.ts';
import { isMain } from './is-main.ts';

/** wrangler shows a plain-text var of 40 or more characters as its first 37 and "...". */
export const WRANGLER_SHOWN = 37;
/** Any run of 32 or more hex characters (an account id, an audience, a truncated audience), whatever the environment
 *  holds. A dashed UUID has no such run, so wrangler's Version ID stays readable. */
const HEX_RUN = /[0-9a-f]{32,}/gi;

/** The identifiers (tools/ids.ts, the team host included: wrangler prints TEAM_DOMAIN as gen-wrangler wrote it), plus
 *  the API token, which is a secret rather than an identifier; each also as wrangler truncates it. Replaced in any
 *  case, the longest value first; then every long hex run. The matcher is built once; the masker is reused per line. */
export function makeMasker(env: Record<string, string | undefined> = process.env): (text: string) => string {
  const token = env.CLOUDFLARE_API_TOKEN?.replace(/[\r\n]/g, '').trim() ?? '';
  const full = [...identifierValues(env, { team: true }), token];
  const ids = idPattern([...full, ...full.map((v) => v.slice(0, WRANGLER_SHOWN))], 'gi');
  return (text) => (ids ? text.replace(ids, '<redacted>') : text).replace(HEX_RUN, '<redacted>');
}

if (isMain(import.meta.url)) {
  const mask = makeMasker(process.env);
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) console.log(mask(line));
}
