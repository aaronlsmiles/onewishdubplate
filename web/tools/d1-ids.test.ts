import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// tools/d1-ids.sh, sourced as stage.sh and deploy.sh source it, with a stub node standing in for cf-api.ts d1-id.
const repo = fileURLToPath(new URL('..', import.meta.url));
const bash = existsSync('/bin/bash') ? '/bin/bash' : 'bash';
const PROD = '11111111-1111-4111-8111-111111111111';
const STAG = '22222222-2222-4222-8222-222222222222';

function lookup(stage: string, o: { prodRc?: number; stagRc?: number; prodId?: string; stagId?: string } = {}) {
  const bin = mkdtempSync(join(tmpdir(), 'owd-d1ids-'));
  writeFileSync(join(bin, 'node'), `#!/usr/bin/env bash
case "$*" in
  "tools/cf-api.ts d1-id onewishdubplate-room") [ "$PROD_RC" = 0 ] && echo "$PROD_ID"; [ "$PROD_RC" = 0 ] || echo "prod lookup said why" >&2; exit "$PROD_RC" ;;
  "tools/cf-api.ts d1-id onewishdubplate-room-staging") [ "$STAG_RC" = 0 ] && echo "$STAG_ID"; [ "$STAG_RC" = 0 ] || echo "staging lookup said why" >&2; exit "$STAG_RC" ;;
  *) exit 99 ;;
esac
`);
  chmodSync(join(bin, 'node'), 0o755);
  const script = 'set -euo pipefail; . tools/d1-ids.sh; owd_d1_ids "$1" || exit 1; echo "prod=${OWD_D1_ID:-none} staging=${OWD_D1_ID_STAGING:-none}"';
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, PROD_RC: String(o.prodRc ?? 0), STAG_RC: String(o.stagRc ?? 0), PROD_ID: o.prodId ?? PROD, STAG_ID: o.stagId ?? STAG } as Record<string, string | undefined>;
  delete env.OWD_D1_ID;
  delete env.OWD_D1_ID_STAGING;
  const r = spawnSync(bash, ['-c', script, '_', stage], { cwd: repo, encoding: 'utf8', env });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

describe('tools/d1-ids.sh', () => {
  it.each(['staging', 'production'])('%s: exports both ids when both databases exist', (stage) => {
    expect(lookup(stage)).toEqual({ status: 0, out: `prod=${PROD} staging=${STAG}\n`, err: '' });
  });
  it('a staging stage now exports the production id when it exists, and skips it quietly when it does not (exit 3)', () => {
    expect(lookup('staging').out).toBe(`prod=${PROD} staging=${STAG}\n`);
    expect(lookup('staging', { prodRc: 3 })).toEqual({ status: 0, out: `prod=none staging=${STAG}\n`, err: '' });
  });
  it('production is lenient about staging only for exit 3', () => {
    expect(lookup('production', { stagRc: 3 }).out).toBe(`prod=${PROD} staging=none\n`);
    const r = lookup('production', { stagRc: 1 });
    expect(r.status).toBe(1);
    expect(r.err).toContain('the lookup of onewishdubplate-room-staging failed (d1-id exit 1)');
  });
  it.each([
    ['staging', { stagRc: 3 }, 'onewishdubplate-room-staging'], ['staging', { stagRc: 1 }, 'onewishdubplate-room-staging'],
    ['production', { prodRc: 3 }, 'onewishdubplate-room'], ['production', { prodRc: 1 }, 'onewishdubplate-room'],
  ] as const)('%s: any failure looking up its own database stops (%j)', (stage, o, name) => {
    const r = lookup(stage, o);
    expect(r.status).toBe(1);
    expect(r.out).toBe('');
    expect(r.err).toContain(`the lookup of ${name} failed`);
  });
  it('a failure other than exit 3 for the other stage stops, and shows its message', () => {
    const r = lookup('staging', { prodRc: 2 });
    expect(r.status).toBe(1);
    expect(r.err).toContain('prod lookup said why');
    expect(r.err).toContain('the lookup of onewishdubplate-room failed (d1-id exit 2)');
  });
  it.each([
    ['staging', { stagId: 'not-a-uuid' }, 'onewishdubplate-room-staging'], ['staging', { prodId: 'x' }, 'onewishdubplate-room'],
    ['production', { prodId: 'nope' }, 'onewishdubplate-room'], ['production', { stagId: '' }, 'onewishdubplate-room-staging'],
  ] as const)('%s: an id that is not a UUID stops (%j)', (stage, o, name) => {
    const r = lookup(stage, o);
    expect(r.status).toBe(1);
    expect(r.err).toContain(`the id looked up for ${name} is not a UUID`);
  });
});
