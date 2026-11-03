// Writes the gitignored wrangler.stage.jsonc for both stages from the environment (run it under op run). The committed
// wrangler.jsonc stays the plain local/static config; a stage build points the adapter at this file (OWD_WRANGLER_CONFIG).
// Production sits at the top level, staging under env.staging; CLOUDFLARE_ENV picks one at build time.
// Usage: node tools/gen-wrangler.ts [out-file]   (default: wrangler.stage.jsonc in web/)
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { D1_NAMES, type Stage } from '@owd/engine/cf-api';
import { CAP_VARS, DEFAULT_CAPS, type Caps } from '../src/lib/room/db.ts';
import { PREFIX_VAR, ROOM_PREFIXES } from '../src/lib/room/prefix.ts';
import { isMain } from './is-main.ts';

export const NAMES: Record<Stage, string> = { production: 'onewishdubplate', staging: 'onewishdubplate-staging' };
export const HOSTS: Record<Stage, string> = { production: 'onewishdubplate.studionephele.com', staging: 'staging-onewishdubplate.studionephele.com' };
/** The Worker runs first on the room's page and its api, so the asset layer never answers them (with a 404 page set it
 *  would not call the Worker at all). An Access wildcard path does not cover its parent, so /room is listed beside
 *  /room/*. The prerendered replay at / is served from the assets. */
export const ROOM_PATHS = ['/room', '/room/*', '/api/*'];
/** The shared media bucket behind media.studionephele.com: the start frame is read from it and the visitors' drafts
 *  are written to it, each stage under its own prefix (OWD_ROOM_PREFIX, src/lib/room/prefix.ts). */
export const R2_BINDING = 'MEDIA';
export const R2_BUCKET = 'stilldrawn-media';
/** The kill switch's var: "1" opens the wish path, anything else closes it. Closed unless the stage says otherwise. */
export const OPEN_VAR = 'OWD_ROOM_OPEN';
/** The Worker's own entry (src/worker.ts): the adapter's fetch handler plus the room pass on a cron. */
export const MAIN = './src/worker.ts';
/** The room pass every 15 minutes: drafts finish and stuck takes are swept even when nobody loads the page. */
export const CRONS = ['*/15 * * * *'];


/** The Access team as the Worker's TEAM_DOMAIN holds it: no scheme or path, lower case, and a bare team name gets
 *  `.cloudflareaccess.com`. gen-wrangler writes it this way and check-stage expects it this way. */
export function normTeamDomain(v: string | undefined): string | undefined {
  const t = (v ?? '').trim().toLowerCase().replace(/^https:\/\//, '').split('/')[0];
  if (!t) return undefined;
  return t.includes('.') ? t : `${t}.cloudflareaccess.com`;
}

/** Caps as the Worker's vars hold them: whole numbers as strings. Unset ones take db.ts's defaults. */
export type CapVars = Partial<Record<keyof Caps, string>>;
export interface StageIds { d1Id?: string; teamDomain?: string; policyAud?: string; caps?: CapVars; open?: '0' | '1' }

/** The four cap vars for a stage: its own value where given, else the default. They are written beside the Access vars
 *  so a stage's ceiling is visible in its config (staging can set 1). */
function capVars(caps: CapVars = {}): Record<string, string> {
  return Object.fromEntries((Object.keys(CAP_VARS) as (keyof Caps)[]).map((k) => [CAP_VARS[k], caps[k] ?? String(DEFAULT_CAPS[k])]));
}

function block(stage: Stage, ids: StageIds) {
  return {
    name: NAMES[stage],
    workers_dev: false,
    preview_urls: false,
    routes: [{ pattern: HOSTS[stage], custom_domain: true }],
    triggers: { crons: CRONS },
    assets: { binding: 'ASSETS', directory: './dist/client', not_found_handling: '404-page', run_worker_first: ROOM_PATHS },
    ...(ids.d1Id ? { d1_databases: [{ binding: 'DB', database_name: D1_NAMES[stage], database_id: ids.d1Id, migrations_dir: 'migrations' }] } : {}),
    r2_buckets: [{ binding: R2_BINDING, bucket_name: R2_BUCKET }],
    ...(ids.teamDomain && ids.policyAud
      ? { vars: { TEAM_DOMAIN: ids.teamDomain, POLICY_AUD: ids.policyAud, ...capVars(ids.caps), [OPEN_VAR]: ids.open ?? '0', [PREFIX_VAR]: ROOM_PREFIXES[stage] } }
      : {}),
  };
}

export function renderConfig(ids: Record<Stage, StageIds>) {
  return {
    main: MAIN,
    compatibility_date: '2026-10-16',
    compatibility_flags: ['nodejs_compat', 'global_fetch_strictly_public'],
    observability: { enabled: true },
    // The adapter writes upload_source_maps: true (and emits .map files) when the input config leaves it unset; the room never uploads them (check-stage refuses either). The staging env inherits it.
    upload_source_maps: false,
    ...block('production', ids.production),
    env: { staging: block('staging', ids.staging) },
  };
}

/** An Access audience as the Worker's POLICY_AUD holds it: trimmed and lower case (accessConfig and check-stage read
 *  it so); blank is none. */
export function normPolicyAud(v: string | undefined): string | undefined {
  return v?.trim().toLowerCase() || undefined;
}

/** A D1 id trimmed, as the audiences are; blank is none. */
export const trimId = (v: string | undefined): string | undefined => v?.trim() || undefined;

/** A stage's cap overrides from the environment: OWD_CAP_<NAME> for production, OWD_CAP_<NAME>_STAGING for staging. Blank
 *  is unset; anything but a whole number throws, naming the variable and never the value. */
export function capsFromEnv(env: NodeJS.ProcessEnv, suffix: '' | '_STAGING'): CapVars {
  const out: CapVars = {};
  for (const k of Object.keys(CAP_VARS) as (keyof Caps)[]) {
    const name = CAP_VARS[k] + suffix;
    const v = env[name]?.trim();
    if (!v) continue;
    if (!/^\d{1,9}$/.test(v)) throw new Error(`${name} must be a whole number`);
    out[k] = String(Number(v));
  }
  return out;
}

/** A stage's kill switch from the environment: OWD_ROOM_OPEN for production, OWD_ROOM_OPEN_STAGING for staging. Blank
 *  is closed; anything but 0 or 1 throws, naming the variable. */
export function openFromEnv(env: NodeJS.ProcessEnv, suffix: '' | '_STAGING'): '0' | '1' {
  const name = OPEN_VAR + suffix;
  const v = env[name]?.trim();
  if (!v) return '0';
  if (v !== '0' && v !== '1') throw new Error(`${name} must be 0 or 1`);
  return v;
}

export function idsFromEnv(env: NodeJS.ProcessEnv = process.env): Record<Stage, StageIds> {
  return {
    production: {
      d1Id: trimId(env.OWD_D1_ID), teamDomain: normTeamDomain(env.OWD_TEAM_DOMAIN), policyAud: normPolicyAud(env.OWD_POLICY_AUD),
      caps: capsFromEnv(env, ''), open: openFromEnv(env, ''),
    },
    staging: {
      d1Id: trimId(env.OWD_D1_ID_STAGING), teamDomain: normTeamDomain(env.OWD_TEAM_DOMAIN), policyAud: normPolicyAud(env.OWD_POLICY_AUD_STAGING),
      caps: capsFromEnv(env, '_STAGING'), open: openFromEnv(env, '_STAGING'),
    },
  };
}

if (isMain(import.meta.url)) {
  const out = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../wrangler.stage.jsonc', import.meta.url));
  const header = '// Generated by tools/gen-wrangler.ts from the environment. Gitignored: never edit or commit it.\n';
  writeFileSync(out, header + JSON.stringify(renderConfig(idsFromEnv()), null, 2) + '\n');
  console.log('wrote wrangler.stage.jsonc');
}
