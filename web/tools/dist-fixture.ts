// Test helper (not a test): builds a fake dist/ for one stage, optionally inside a fake repo root.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { D1_NAMES, type Stage } from '@owd/engine/cf-api';
import { CRONS, HOSTS, NAMES, R2_BINDING, R2_BUCKET, ROOM_PATHS } from './gen-wrangler.ts';
import { PREFIX_VAR, ROOM_PREFIXES } from '../src/lib/room/prefix.ts';

/** Fixture values for the room's bindings: a stage's own D1 and Access audience, and the account's team. */
export const FIXTURE_IDS = {
  d1: { production: '11111111-1111-4111-8111-111111111111', staging: '22222222-2222-4222-8222-222222222222' },
  team: 'fixture.cloudflareaccess.com',
  aud: { production: 'b'.repeat(64), staging: 'c'.repeat(64) },
} as const;

export function makeDist(stage: Stage, files: Record<string, string> = {}, wrangler: Record<string, unknown> = {}, dir = mkdtempSync(join(tmpdir(), 'owd-dist-'))) {
  for (const [p, body] of Object.entries({ 'index.html': '<html></html>', ...files })) {
    mkdirSync(dirname(join(dir, 'client', p)), { recursive: true });
    writeFileSync(join(dir, 'client', p), body);
  }
  mkdirSync(join(dir, 'server'), { recursive: true });
  writeFileSync(join(dir, 'server', 'entry.mjs'), 'export default {};\n'); // the stage check needs some server code to look in
  writeFileSync(join(dir, 'server', 'wrangler.json'), JSON.stringify({
    name: NAMES[stage], workers_dev: false, preview_urls: false,
    routes: [{ pattern: HOSTS[stage], custom_domain: true }], assets: { directory: '../client', run_worker_first: ROOM_PATHS },
    d1_databases: [{ binding: 'DB', database_name: D1_NAMES[stage], database_id: FIXTURE_IDS.d1[stage] }],
    r2_buckets: [{ binding: R2_BINDING, bucket_name: R2_BUCKET }],
    triggers: { crons: CRONS },
    // What the adapter writes once the input config says false (it writes true when the input leaves it unset).
    upload_source_maps: false,
    ...wrangler,
    // The stage's clip prefix is always there unless a test sets it: a test that swaps the vars is about something else.
    vars: { [PREFIX_VAR]: ROOM_PREFIXES[stage], ...((wrangler.vars as Record<string, unknown> | undefined) ?? { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud[stage] }) },
  }));
  return dir;
}

/** A fake repo root holding dist/ and the .wrangler/deploy/config.json that points into it. Returns { root, dist }. */
export function makeProject(stage: Stage, files: Record<string, string> = {}, wrangler: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'owd-proj-'));
  const dist = makeDist(stage, files, wrangler, join(root, 'dist'));
  mkdirSync(join(root, '.wrangler', 'deploy'), { recursive: true });
  writeFileSync(join(root, '.wrangler', 'deploy', 'config.json'), JSON.stringify({ configPath: '../../dist/server/wrangler.json' }));
  return { root, dist };
}
