import { describe, expect, it, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
// These tests spawn bash with stub op, node and npx; on a busy machine one run took 5.4 s, past Vitest's 5 s default.
vi.setConfig({ testTimeout: 30_000 });

describe('deploy-production.sh', () => {
  it.each([undefined, 'no', 'YES'])('refuses with GO_LIVE=%s and deploys nothing', (go) => {
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: process.env.PATH ?? '' };
    delete env.GO_LIVE;
    if (go !== undefined) env.GO_LIVE = go;
    const r = spawnSync('bash', ['tools/deploy-production.sh'], { cwd: repo, env, encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/refusing: production is public/);
  });
  it('is refused the same way through deploy.sh', () => {
    const env = { ...process.env };
    delete env.GO_LIVE;
    const r = spawnSync('bash', ['tools/deploy.sh', 'production'], { cwd: repo, env, encoding: 'utf8' });
    expect(r.status).toBe(2);
  });
});

describe('deploy.sh scan paths', () => {
  it('stops before staging or deploying when a scan path is missing', () => {
    const root = mkdtempSync(join(tmpdir(), 'owd-deploy-'));
    mkdirSync(join(root, 'tools'));
    copyFileSync(join(repo, 'tools', 'deploy.sh'), join(root, 'tools', 'deploy.sh'));
    const envOp = join(root, 'env.op');
    writeFileSync(envOp, '');
    // a stub op that would leave a marker if the script ever reached it
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'op'), `#!/usr/bin/env bash\ntouch "${root}/op-was-run"\n`);
    chmodSync(join(bin, 'op'), 0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, ENV_OP: envOp };
    const r = spawnSync('bash', ['tools/deploy.sh', 'staging'], { cwd: root, env, encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('scan path missing: src');
    expect(existsSync(join(root, 'op-was-run'))).toBe(false);
  });
});

describe('stage.sh', () => {
  // Running it means a full build, which would clobber dist/, so check the order in the script instead:
  // a leftover OWD_DIST must be cleared before the gate runs, or it could point check-stage at another build.
  it('clears OWD_DIST before check-stage runs', () => {
    const lines = readFileSync(join(repo, 'tools', 'stage.sh'), 'utf8').split('\n');
    const unset = lines.findIndex((l) => /^unset OWD_DIST$/.test(l));
    const check = lines.findIndex((l) => l.startsWith('node tools/check-stage.ts'));
    expect(unset).toBeGreaterThan(-1);
    expect(unset).toBeLessThan(check);
  });
});

describe('stage.sh looks the D1 ids up through tools/d1-ids.sh', () => {
  const lines = readFileSync(join(repo, 'tools', 'stage.sh'), 'utf8').split('\n');
  const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
  it('sources the helper and looks both ids up before generating the config; a failed lookup stops the stage', () => {
    const gen = at(/^node tools\/gen-wrangler\.ts/);
    const src = at(/^\. tools\/d1-ids\.sh$/);
    const call = at(/^owd_d1_ids "\$stage" \|\| exit 1$/);
    expect(src).toBeGreaterThan(-1);
    expect(src).toBeLessThan(call);
    expect(call).toBeLessThan(gen);
    expect(lines.some((l) => /cf-api\.ts d1-id/.test(l))).toBe(false);
  });
  it("keeps a leftover config switch out of a stage build, and never echoes an id", () => {
    const text = lines.join('\n');
    expect(at(/^unset OWD_WRANGLER_CONFIG$/)).toBeGreaterThan(-1);
    expect(at(/^unset OWD_WRANGLER_CONFIG$/)).toBeLessThan(at(/^node tools\/gen-wrangler\.ts/));
    expect(text).not.toMatch(/--print|echo "\$OWD_D1/);
  });
});

describe('d1-migrate.sh', () => {
  const run = (args: string[], extra: Record<string, string> = {}, remove: string[] = []) => {
    const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
    for (const k of remove) delete env[k];
    return spawnSync('bash', ['tools/d1-migrate.sh', ...args], { cwd: repo, env, encoding: 'utf8' });
  };
  it('refuses production without GO_LIVE=yes, before it reads any credential', () => {
    for (const go of [undefined, 'no', 'YES']) {
      const r = run(['production', '--create'], go === undefined ? {} : { GO_LIVE: go }, go === undefined ? ['GO_LIVE'] : []);
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/refusing: the production D1/);
    }
  });
  it.each([[[]], [['nope']], [['staging', '--drop']]])('rejects the arguments %j', (args) => {
    const r = run(args);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('usage: tools/d1-migrate.sh');
  });
  it('rejects a third argument', () => {
    const r = run(['staging', '--create', 'extra']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('usage: tools/d1-migrate.sh');
  });
  it('stops when the env file is missing', () => {
    const r = run(['staging'], { ENV_OP: '/nonexistent/env.op' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('missing /nonexistent/env.op');
  });
  it('hands op the stage database name and its --env flag, and plain production no flag', () => {
    const root = mkdtempSync(join(tmpdir(), 'owd-mig-'));
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'op'), `#!/usr/bin/env bash\necho "$*" > "${root}/op-args"\n`);
    chmodSync(join(bin, 'op'), 0o755);
    const envOp = join(root, 'env.op');
    writeFileSync(envOp, '');
    const base = { PATH: `${bin}:${process.env.PATH}`, ENV_OP: envOp };
    expect(run(['staging', '--create'], base).status).toBe(0);
    expect(readFileSync(join(root, 'op-args'), 'utf8')).toMatch(/ _ onewishdubplate-room-staging --create OWD_D1_ID_STAGING --env staging\n$/);
    expect(run(['production'], { ...base, GO_LIVE: 'yes' }).status).toBe(0);
    expect(readFileSync(join(root, 'op-args'), 'utf8')).toMatch(/ _ onewishdubplate-room  OWD_D1_ID\n$/);
  });
});

describe('d1-migrate.sh, the script run under op (stub op, node and npx)', () => {
  const ID = '33333333-3333-4333-8333-333333333333';
  // op runs what follows `--` with this environment; node answers d1-id from STUB_RCS (one return code per d1-id call,
  // exit 0 printing STUB_ID); npx and the rest only log, with the environment wrangler would see.
  function setup() {
    const root = mkdtempSync(join(tmpdir(), 'owd-mig2-'));
    const bin = join(root, 'bin');
    mkdirSync(bin);
    const log = join(root, 'log');
    writeFileSync(log, '');
    writeFileSync(join(bin, 'op'), '#!/usr/bin/env bash\nwhile [ "$1" != -- ]; do shift; done; shift; exec "$@"\n');
    writeFileSync(join(bin, 'node'), `#!/usr/bin/env bash
echo "node $*" >> "$STUB_LOG"
case "$1 $2" in
  "tools/cf-api.ts d1-id")
    rc="$(head -n1 "$STUB_RCS_FILE" 2>/dev/null || echo 0)"; sed -i.bak 1d "$STUB_RCS_FILE" 2>/dev/null
    [ "\${rc:-0}" = 0 ] || { echo "lookup failed" >&2; exit "$rc"; }
    printf '%s\\n' "$STUB_ID" ;;
  "tools/mask-ids.ts "*|"tools/mask-ids.ts") cat ;;
esac
exit 0
`);
    writeFileSync(join(bin, 'npx'), '#!/usr/bin/env bash\necho "npx $* | CLOUDFLARE_ENV=${CLOUDFLARE_ENV-unset} OWD_D1_ID=${OWD_D1_ID-unset} OWD_D1_ID_STAGING=${OWD_D1_ID_STAGING-unset}" >> "$STUB_LOG"\n');
    for (const f of ['op', 'node', 'npx']) chmodSync(join(bin, f), 0o755);
    const envOp = join(root, 'env.op');
    writeFileSync(envOp, '');
    const rcs = join(root, 'rcs');
    return { root, log, run(args: string[], o: { rcs?: string; id?: string; extra?: Record<string, string> } = {}) {
      writeFileSync(rcs, (o.rcs ?? '0 0').split(' ').join('\n') + '\n');
      writeFileSync(log, '');
      const r = spawnSync('bash', ['tools/d1-migrate.sh', ...args], {
        cwd: repo, encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ENV_OP: envOp, STUB_LOG: log, STUB_RCS_FILE: rcs, STUB_ID: o.id ?? ID, GO_LIVE: 'yes', ...(o.extra ?? {}) },
      });
      return { status: r.status, err: r.stderr, out: r.stdout, log: readFileSync(log, 'utf8') };
    } };
  }
  it('migrates an existing database: only the target is looked up, under its stage variable, with CLOUDFLARE_ENV cleared', () => {
    const { run } = setup();
    const r = run(['staging'], { extra: { CLOUDFLARE_ENV: 'production' } });
    expect(r.status, r.err).toBe(0);
    expect(r.log.split('\n').filter((l) => l.startsWith('node tools/cf-api.ts d1-id'))).toEqual([
      'node tools/cf-api.ts d1-id onewishdubplate-room-staging', 'node tools/cf-api.ts d1-id onewishdubplate-room-staging']);
    expect(r.log).not.toMatch(/d1-id onewishdubplate-room( |$)/m);
    expect(r.log).not.toContain('d1-create');
    expect(r.log).toContain('npx wrangler d1 migrations apply onewishdubplate-room-staging --remote -c wrangler.stage.jsonc --env staging | CLOUDFLARE_ENV=unset OWD_D1_ID=unset OWD_D1_ID_STAGING=' + ID);
    const p = run(['production']);
    expect(p.status, p.err).toBe(0);
    expect(p.log).toContain('npx wrangler d1 migrations apply onewishdubplate-room --remote -c wrangler.stage.jsonc | CLOUDFLARE_ENV=unset OWD_D1_ID=' + ID + ' OWD_D1_ID_STAGING=unset');
    expect(p.log).not.toContain('onewishdubplate-room-staging');
  });
  it('names the generated config explicitly, so a build\'s .wrangler/deploy redirect is never followed', () => {
    const { run } = setup();
    for (const args of [['staging'], ['production']]) {
      const r = run(args);
      expect(r.status, r.err).toBe(0);
      const apply = r.log.split('\n').filter((l) => l.startsWith('npx wrangler d1 migrations apply'));
      expect(apply).toHaveLength(1);
      expect(apply[0]).toMatch(/ --remote -c wrangler\.stage\.jsonc( |$)/);
    }
  });
  it('refuses a missing database without --create (exit 2), and creates it with --create', () => {
    const { run } = setup();
    const no = run(['staging'], { rcs: '3' });
    expect(no.status).toBe(2);
    expect(no.err).toContain('no D1 database onewishdubplate-room-staging (run with --create)');
    expect(no.log).not.toContain('d1-create');
    expect(no.log).not.toContain('npx');
    const yes = run(['staging', '--create'], { rcs: '3 0' });
    expect(yes.status, yes.err).toBe(0);
    expect(yes.log).toContain('node tools/cf-api.ts d1-create onewishdubplate-room-staging');
    expect(yes.log).toContain('npx wrangler d1 migrations apply');
  });
  it.each(['1', '2'])('stops with the lookup failure (exit %s), keeps its message, and creates nothing even with --create', (rc) => {
    const { run } = setup();
    const r = run(['staging', '--create'], { rcs: rc });
    expect(r.status).toBe(Number(rc));
    expect(r.err).toContain('lookup failed');
    expect(r.log).not.toContain('d1-create');
    expect(r.log).not.toContain('npx');
  });
  it('accepts an uppercase UUID, as UUID_RE does', () => {
    const { run } = setup();
    const upper = ID.toUpperCase().replace(/3/g, 'A');
    const r = run(['staging'], { id: upper });
    expect(r.status, r.err).toBe(0);
    expect(r.log).toContain(`OWD_D1_ID_STAGING=${upper}`);
  });
  it.each(['not-a-uuid', '', '33333333333343338333333333333333'])('refuses an id that is not a UUID (%j) before wrangler runs', (id) => {
    const { run } = setup();
    const r = run(['staging'], { id });
    expect(r.status).toBe(1);
    expect(r.err).toContain('is not a UUID');
    expect(r.log).not.toContain('npx');
    expect(r.log).not.toContain('gen-wrangler');
  });
  it('stops when the second lookup fails (no `|| true`)', () => {
    const { run } = setup();
    const r = run(['staging'], { rcs: '0 1' });
    expect(r.status).not.toBe(0);
    expect(r.log).not.toContain('npx');
  });
});

describe('deploy.sh exports the D1 ids before wrangler deploys', () => {
  const text = readFileSync(join(repo, 'tools', 'deploy.sh'), 'utf8');
  it('sources tools/d1-ids.sh inside the op run block and calls it for the stage, all before `wrangler deploy`', () => {
    const block = text.indexOf("op run --env-file=\"$env_op\" -- bash -o pipefail -c '");
    const src = text.indexOf('. tools/d1-ids.sh');
    const call = text.indexOf('owd_d1_ids "$1" || exit 1');
    const deploy = text.indexOf('npx wrangler deploy');
    expect(block).toBeGreaterThan(-1);
    expect(block).toBeLessThan(src);
    expect(src).toBeLessThan(call);
    expect(call).toBeLessThan(deploy);
    expect(text).not.toContain('cf-api.ts d1-id');
    expect(text).toContain("' _ \"$stage\"");
  });
});

describe('deploy.sh refuses a dist/ that is not the stage build', () => {
  const text = readFileSync(join(repo, 'tools', 'deploy.sh'), 'utf8');
  it("reads dist/server/wrangler.json's name and compares it with the stage's Worker name, just before `wrangler deploy`", () => {
    const exp = text.indexOf('owd_d1_ids "$1" || exit 1');
    const read = text.indexOf('readFileSync("dist/server/wrangler.json"');
    const refuse = text.indexOf('dist/ is not the staged build');
    const deploy = text.indexOf('npx wrangler deploy');
    expect(read).toBeGreaterThan(exp);
    expect(refuse).toBeGreaterThan(read);
    expect(refuse).toBeLessThan(deploy);
    expect(text).toContain('want=onewishdubplate; else want=onewishdubplate-staging');
    expect(text).toContain('[ "$got" = "$want" ]');
  });
});

describe('deploy.sh checks no identifier is in a tracked file before `wrangler deploy`', () => {
  const text = readFileSync(join(repo, 'tools', 'deploy.sh'), 'utf8');
  it('runs tracked-ids on this repo and the hub, under op run, after the D1 id is exported and before the deploy', () => {
    const exp = text.indexOf('owd_d1_ids "$1" || exit 1');
    const check = text.indexOf('node tools/tracked-ids.ts .. "$2"');
    const deploy = text.indexOf('npx wrangler deploy');
    const block = text.indexOf("op run --env-file=\"$env_op\" -- bash -o pipefail -c '");
    expect(check).toBeGreaterThan(-1);
    expect(block).toBeLessThan(check);
    expect(exp).toBeLessThan(check);
    expect(check).toBeLessThan(deploy);
    expect(text).toContain("' _ \"$stage\" \"$hub\"");
  });
});

// tracked-ids looks for both D1 ids, so the other stage's is looked up too (security review 2, C.9): leniently, since
// production's database may not exist yet when staging deploys (d1-id exits 3 for that), and strictly otherwise.
describe("deploy.sh also exports the other stage's D1 id before tracked-ids runs", () => {
  const text = readFileSync(join(repo, 'tools', 'deploy.sh'), 'utf8');
  it('runs the block as written: exit 3 skips, another failure stops before tracked-ids, a found id is exported', () => {
    // The block between the op run quotes, run with a stub node; nothing else of deploy.sh runs.
    const start = text.indexOf("bash -o pipefail -c '") + "bash -o pipefail -c '".length;
    // The block is one single-quoted bash -c argument: '"'"' inside it stands for one quote.
    const body = text.slice(start, text.indexOf("' _ \"$stage\" \"$hub\"")).replace(/'"'"'/g, "'");
    const bin = mkdtempSync(join(tmpdir(), 'owd-node-'));
    writeFileSync(join(bin, 'node'), `#!/usr/bin/env bash
case "$*" in
  "tools/cf-api.ts d1-id onewishdubplate-room-staging") echo 22222222-2222-4222-8222-222222222222 ;;
  "tools/cf-api.ts d1-id onewishdubplate-room") [ "$OTHER_RC" = 0 ] && echo 11111111-1111-4111-8111-111111111111; exit "$OTHER_RC" ;;
  "tools/tracked-ids.ts .. hub") echo "tracked-ids saw prod=\${OWD_D1_ID:-none} staging=\${OWD_D1_ID_STAGING:-none}"; exit 9 ;;
  -e*) printf onewishdubplate-staging ;;
esac
`);
    chmodSync(join(bin, 'node'), 0o755);
    // macOS's own bash (3.2) where it exists: deploy.sh must run on it.
    const go = (rc: string) => spawnSync(existsSync('/bin/bash') ? '/bin/bash' : 'bash', ['-o', 'pipefail', '-c', body, '_', 'staging', 'hub'], {
      cwd: repo, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, OTHER_RC: rc, OWD_D1_ID: '', OWD_D1_ID_STAGING: '' },
    });
    const found = go('0');
    expect(found.stdout).toContain('tracked-ids saw prod=11111111-1111-4111-8111-111111111111 staging=22222222-2222-4222-8222-222222222222');
    const missing = go('3');
    expect(missing.stdout).toContain('tracked-ids saw prod=none staging=22222222-2222-4222-8222-222222222222');
    const failed = go('1');
    expect(failed.status).toBe(1);
    expect(failed.stdout).not.toContain('tracked-ids saw');
    expect(failed.stderr).toContain('the lookup of onewishdubplate-room failed');
  });
});
