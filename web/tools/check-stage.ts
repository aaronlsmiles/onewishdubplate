// Pre-deploy checks on dist/ for one stage. Exit 1 with every failure listed.
// The Worker config is the one `wrangler deploy` will read, found through .wrangler/deploy/config.json (the adapter
// writes it to dist/server/wrangler.json for a server build and to dist/client/wrangler.json for a static one).
// Usage: node tools/check-stage.ts <staging|production>   (under op run, so the identifiers can be checked)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { D1_NAMES, UUID_RE, type Stage } from '@owd/engine/cf-api';
import { CAP_VARS } from '../src/lib/room/db.ts';
import { PREFIX_VAR, ROOM_PREFIXES } from '../src/lib/room/prefix.ts';
import { CRONS, HOSTS, NAMES, normTeamDomain, OPEN_VAR, R2_BINDING, R2_BUCKET, ROOM_PATHS } from './gen-wrangler.ts';
import { identifierValues, idPattern } from './ids.ts';
import { isMain } from './is-main.ts';
import { AUD_RE, TEAM_RE } from '../src/lib/room/access.ts';

const FORBIDDEN = /(^|\/)(\.env[^/]*|\.dev\.vars|[^/]*\.op|[^/]*\.(test|spec)\.[cm]?[jt]sx?|wrangler\.jsonc?|[^/]*\.map)$/;
/** A room or private folder at any depth, in any case. */
const PRIVATE_SEGMENT = /(^|\/)(room|private)(\/|$)/i;
/** A client file whose first path segment starts with "room", in any case (room.html, Room/x.html, room-cv.pdf), would
 *  be served as a static asset beside the gated room, never through the Worker. */
const ROOM_LIKE = /^room/i;
/** What only a local build may carry: the e2e's test keys and the overrides that point the two upstream clients at the e2e's fake servers (src/lib/room/upstream.ts;
 *  `runway-output.test` is the fake's address for a finished draft). Each is a var name or an address that exists in the code only inside a branch a stage build folds away. */
export const LOCAL_ONLY_VARS = ['LOCAL_ACCESS_JWKS', 'LOCAL_ANTHROPIC_BASE', 'LOCAL_RUNWAY_BASE'] as const;
export const LOCAL_ONLY_CODE = [...LOCAL_ONLY_VARS, 'runway-output.test'] as const;
/** Worker secrets: set with `wrangler secret put`, never in the config's vars. */
export const SECRET_NAMES = ['ANTHROPIC_API_KEY', 'RUNWAYML_API_SECRET', 'OWD_EMAIL_SALT', 'OWD_BANNED'] as const;

/** What this stage's Worker config must name, from the deploy's environment (undefined parts are not checked here;
 *  the command fails closed when a required part is missing). */
export interface StageExpect { d1Id?: string; teamDomain?: string; policyAud?: string; otherAud?: string }
export interface CheckOpts { expect?: StageExpect }

/** One case-insensitive matcher of the identifier values (idPattern, tools/ids.ts), for a file's latin1 text (every
 *  byte one character, so a binary is read by its bytes); null when there is nothing to look for. */
export const idMatcher = (ids: string[]): RegExp | null => idPattern(ids, 'i');

function* walk(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/** Everything wrong with dist/ for this stage; empty means it may deploy. ids are values that must not ship. */
export function checkStage(dist: string, stage: Stage, ids: string[] = [], wranglerPath = join(dist, 'server', 'wrangler.json'), opts: CheckOpts = {}): string[] {
  const fails: string[] = [];
  const client = join(dist, 'client');
  if (!existsSync(client)) return [`missing ${client}`];
  if (!existsSync(join(client, 'index.html'))) fails.push('missing client/index.html');
  // The app uses no _redirects; a splat in one (/*, /:a/b) could answer a room spelling before the Worker sees it.
  if (existsSync(join(client, '_redirects'))) fails.push('client/_redirects must not ship (the app uses none)');
  const ship = idMatcher(ids);
  for (const f of walk(client)) {
    const r = relative(client, f);
    if (FORBIDDEN.test(r) || PRIVATE_SEGMENT.test(r) || ROOM_LIKE.test(r.split(sep)[0])) fails.push(`must not ship: client/${r}`);
    const body = readFileSync(f);
    if (ship?.test(body.toString('latin1'))) fails.push(`an identifier ships in client/${r}`);
  }
  if (!existsSync(wranglerPath)) return [...fails, `missing Worker config ${relative(dist, wranglerPath)}`];
  const w = JSON.parse(readFileSync(wranglerPath, 'utf8'));
  if (w.name !== NAMES[stage]) fails.push(`worker name ${w.name}, want ${NAMES[stage]}`);
  if (w.workers_dev !== false) fails.push('workers_dev must be false');
  if (w.preview_urls !== false) fails.push('preview_urls must be false');
  const routes = JSON.stringify(w.routes ?? []);
  if (routes !== JSON.stringify([{ pattern: HOSTS[stage], custom_domain: true }]))
    fails.push(`routes ${routes}, want only ${HOSTS[stage]} as a custom domain`);
  // The assets are dist/client and nothing else: resolved from the config's own folder, as wrangler reads it; never a
  // Workers Sites bucket.
  const dir = w.assets?.directory;
  if (typeof dir !== 'string' || resolve(dirname(wranglerPath), dir) !== resolve(client)) fails.push('assets.directory must be dist/client');
  if ('site' in w) fails.push('the Worker config must not carry a site key (Workers Sites)');
  // Exactly the room paths: anything more (a negation such as !/room/*, or /*) changes what the Worker sees first.
  const first: unknown[] = Array.isArray(w.assets?.run_worker_first) ? w.assets.run_worker_first : [];
  const want = `want exactly ${ROOM_PATHS.join(' and ')}`;
  for (const p of ROOM_PATHS) if (!first.includes(p)) fails.push(`assets.run_worker_first lacks ${p}`);
  for (const p of first) if (!ROOM_PATHS.includes(p as string)) fails.push(`assets.run_worker_first carries ${JSON.stringify(p)}; ${want}`);
  if (new Set(first).size !== first.length) fails.push(`assets.run_worker_first repeats an entry; ${want}`);
  for (const db of Array.isArray(w.d1_databases) ? w.d1_databases : [])
    if (db?.database_name !== D1_NAMES[stage]) fails.push(`d1 database_name ${db?.database_name}, want ${D1_NAMES[stage]}`);
  // The room's bindings: this stage's own D1 and Access audience, never the other stage's.
  const dbs: { binding?: string; database_id?: string }[] = Array.isArray(w.d1_databases) ? w.d1_databases : [];
  if (dbs.length !== 1 || dbs[0]?.binding !== 'DB') fails.push('the Worker needs exactly one D1 binding, DB');
  // The room pass's cron, and no other trigger.
  if (JSON.stringify(w.triggers?.crons ?? []) !== JSON.stringify(CRONS)) fails.push(`triggers.crons ${JSON.stringify(w.triggers?.crons ?? [])}, want ${JSON.stringify(CRONS)}`);
  // The media bucket, and only it: the start frame is read from it and the drafts are written to it.
  const r2: { binding?: string; bucket_name?: string }[] = Array.isArray(w.r2_buckets) ? w.r2_buckets : [];
  if (r2.length !== 1 || r2[0]?.binding !== R2_BINDING || r2[0]?.bucket_name !== R2_BUCKET) fails.push(`the Worker needs exactly one R2 binding, ${R2_BINDING} to ${R2_BUCKET}`);
  const e = opts.expect ?? {};
  const norm = (v?: string) => v?.trim().toLowerCase();
  if (dbs.length === 1 && !UUID_RE.test(String(dbs[0]?.database_id ?? ''))) fails.push('d1 database_id is not a UUID');
  if (e.d1Id && dbs[0]?.database_id !== e.d1Id.trim()) fails.push(`d1 database_id is not the ${stage} database`);
  const vars: Record<string, unknown> = w.vars ?? {};
  if (!TEAM_RE.test(String(vars.TEAM_DOMAIN ?? ''))) fails.push('vars.TEAM_DOMAIN is not a <team>.cloudflareaccess.com host');
  else if (e.teamDomain && vars.TEAM_DOMAIN !== norm(e.teamDomain)) fails.push("vars.TEAM_DOMAIN is not this account's team");
  if (!AUD_RE.test(String(vars.POLICY_AUD ?? ''))) fails.push('vars.POLICY_AUD is not an Access audience tag');
  else {
    if (e.policyAud && vars.POLICY_AUD !== norm(e.policyAud)) fails.push(`vars.POLICY_AUD is not the ${stage} audience`);
    if (e.otherAud && vars.POLICY_AUD === norm(e.otherAud)) fails.push("vars.POLICY_AUD is the other stage's audience");
  }
  // A cap var that is set must be a whole number (db.ts reads anything else as 0, which would close the room).
  for (const name of Object.values(CAP_VARS)) if (name in vars && !/^\d{1,9}$/.test(String(vars[name]))) fails.push(`vars.${name} is not a whole number`);
  // The kill switch, when set, is "1" (open) or "0" (closed). The Worker reads anything else as closed, but a typo
  // should stop the deploy rather than quietly close the room.
  if (OPEN_VAR in vars && vars[OPEN_VAR] !== '0' && vars[OPEN_VAR] !== '1') fails.push(`vars.${OPEN_VAR} is not 0 or 1`);
  // Each stage writes its drafts under its own prefix, and only there: staging's takedowns and tests never reach production's.
  if (vars[PREFIX_VAR] !== ROOM_PREFIXES[stage]) fails.push(`vars.${PREFIX_VAR} must be ${ROOM_PREFIXES[stage]} for ${stage}`);
  // Source maps would carry the server code, comments and all, to Cloudflare's dashboard; the room never uploads them.
  // The adapter writes true when the input config leaves it unset, so the Worker config must say false outright.
  if (w.upload_source_maps !== false) fails.push('upload_source_maps must be false');
  // The e2e's test keys are opt-in for a local build only (F5 call 53): never in vars, never in a file, never in server code. The same holds for the
  // overrides that point the arbiter and Runway at the e2e's fake servers: a stage build must reach only the real APIs.
  if ('LOCAL_ACCESS_JWKS' in vars) fails.push('vars carry the local test keys');
  for (const k of LOCAL_ONLY_VARS) if (k !== 'LOCAL_ACCESS_JWKS' && k in vars) fails.push(`vars carry the local-only override ${k}`);
  // A secret is a Worker secret (wrangler secret put), never a plain var: vars are readable in the dashboard and in
  // wrangler's output. Only the name is reported.
  for (const k of SECRET_NAMES) if (k in vars) fails.push(`vars carry the secret ${k}`);
  // The server code is whatever sits next to the Worker config the deploy reads, wherever the adapter put it.
  const code = dirname(wranglerPath);
  for (const d of new Set([code, join(dist, 'server')])) if (existsSync(join(d, '.dev.vars'))) fails.push(`must not ship: ${relative(dist, join(d, '.dev.vars'))}`);
  // ...and no .map file beside it either: the server code's maps are never part of a deploy.
  const maps = new Set<string>();
  for (const d of new Set([code, join(dist, 'server')])) if (existsSync(d)) for (const f of walk(d)) if (/\.map$/i.test(f)) maps.add(relative(dist, f));
  for (const m of maps) fails.push(`must not ship: ${m}`);
  let scanned = 0;
  for (const f of walk(code)) {
    if (!/\.(mjs|js|cjs)$/.test(f)) continue;
    scanned++;
    const text = readFileSync(f, 'utf8');
    if (text.includes('LOCAL_ACCESS_JWKS')) fails.push(`the local key path ships in ${relative(dist, f)}`);
    for (const m of LOCAL_ONLY_CODE) if (m !== 'LOCAL_ACCESS_JWKS' && text.includes(m)) fails.push(`a local-only upstream override (${m}) ships in ${relative(dist, f)}`);
  }
  if (!scanned) fails.push('no server code found to check');
  if ('account_id' in w) fails.push('the Worker config must not carry account_id');
  return fails;
}

if (isMain(import.meta.url)) {
  const stage = process.argv[2];
  if (stage !== 'staging' && stage !== 'production') {
    console.error('usage: node tools/check-stage.ts <staging|production>');
    process.exit(2);
  }
  const ids = identifierValues(process.env, { team: true });
  // OWD_DIST points the check at another dist/ (tests).
  const dist = process.env.OWD_DIST ? resolve(process.env.OWD_DIST) : fileURLToPath(new URL('../dist', import.meta.url));
  // Check the config wrangler will actually deploy: the one <root>/.wrangler/deploy/config.json points at, inside dist/.
  const redirect = join(dirname(dist), '.wrangler', 'deploy', 'config.json');
  let wranglerPath: string | undefined;
  if (existsSync(redirect)) {
    const p = resolve(dirname(redirect), JSON.parse(readFileSync(redirect, 'utf8')).configPath ?? '');
    wranglerPath = p.startsWith(dist + sep) ? p : undefined;
  }
  // Each stage's own D1 id, team and audience come from the environment (op run); a missing part fails the check.
  const env = process.env;
  const stageExpect: StageExpect = stage === 'staging'
    ? { d1Id: env.OWD_D1_ID_STAGING, teamDomain: normTeamDomain(env.OWD_TEAM_DOMAIN), policyAud: env.OWD_POLICY_AUD_STAGING, otherAud: env.OWD_POLICY_AUD }
    : { d1Id: env.OWD_D1_ID, teamDomain: normTeamDomain(env.OWD_TEAM_DOMAIN), policyAud: env.OWD_POLICY_AUD, otherAud: env.OWD_POLICY_AUD_STAGING };
  // Production also needs staging's audience, so a production build can never carry it; staging does not need
  // production's (it may not exist before Gate G).
  const required = stage === 'production' ? (['d1Id', 'teamDomain', 'policyAud', 'otherAud'] as const) : (['d1Id', 'teamDomain', 'policyAud'] as const);
  const missing = required.filter((k) => !stageExpect[k]?.trim());
  const aud = (v?: string) => v?.trim().toLowerCase();
  const opts: CheckOpts = { expect: stageExpect };
  const fails = wranglerPath ? checkStage(dist, stage, ids, wranglerPath, opts) : ['no .wrangler/deploy/config.json pointing into dist/ (did the build run?)'];
  if (aud(env.OWD_POLICY_AUD) && aud(env.OWD_POLICY_AUD) === aud(env.OWD_POLICY_AUD_STAGING)) fails.push("the two stages' audiences must differ");
  if (missing.length) fails.push(`the ${stage} stage needs its D1 id, team domain and audience in the environment (missing: ${missing.join(', ')})`);
  if (fails.length) {
    console.error(`stage check FAILED (${stage}):\n  - ${fails.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`stage check passed (${stage}; ${ids.length} identifier value(s) checked)`);
}
