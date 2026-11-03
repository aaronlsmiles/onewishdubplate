import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkStage, idMatcher, SECRET_NAMES } from './check-stage.ts';
import { MIN_ID_LENGTH } from './ids.ts';
import { D1_NAMES } from '@owd/engine/cf-api';
import { ROOM_PATHS } from './gen-wrangler.ts';
import { FIXTURE_IDS, makeDist, makeProject } from './dist-fixture.ts';

describe('checkStage', () => {
  it('passes a correct staging build and a correct production build', () => {
    expect(checkStage(makeDist('staging'), 'staging')).toEqual([]);
    expect(checkStage(makeDist('production'), 'production')).toEqual([]);
  });
  it('fails a build with no home page', () => {
    const dist = makeDist('staging');
    rmSync(join(dist, 'client', 'index.html'));
    expect(checkStage(dist, 'staging')).toContain('missing client/index.html');
  });
  it.each(['.env', '.env.local', '.dev.vars', 'tools/x.op', 'a.test.ts', 'e2e/b.spec.ts', 'wrangler.jsonc', 'wrangler.json', '_astro/a.js.map', 'room/index.html'])(
    'refuses to ship %s', (p) => {
      expect(checkStage(makeDist('staging', { [p]: 'x' }), 'staging')).toContain(`must not ship: client/${p}`);
    });
  it('fails when an identifier ships in the static build', () => {
    const id = '0123456789abcdef0123456789abcdef';
    expect(checkStage(makeDist('staging', { '_astro/a.js': `const x="${id}"` }), 'staging', [id]))
      .toContain('an identifier ships in client/_astro/a.js');
    expect(checkStage(makeDist('staging', { '_astro/a.js': `const x="${id.toUpperCase()}"` }), 'staging', [id]))
      .toContain('an identifier ships in client/_astro/a.js');
  });
  // One case-insensitive matcher of the escaped values, run on each file's latin1 text (round-3 review).
  it('idMatcher matches each value literally, in any case, and drops values shorter than MIN_ID_LENGTH', () => {
    const re = idMatcher(['fixture.cloudflareaccess.com', 'aud+(xy)', 'ABCDEF0123456789', 'a'.repeat(MIN_ID_LENGTH - 1)])!;
    expect(re.flags).toContain('i');
    expect(re.test('host FIXTURE.CloudflareAccess.com here')).toBe(true);
    expect(re.test('host fixtureXcloudflareaccess.com here')).toBe(false);
    expect(re.test('x AUD+(XY) y')).toBe(true);
    expect(re.test('abcdef0123456789')).toBe(true);
    expect(re.test('a'.repeat(MIN_ID_LENGTH - 1))).toBe(false);
    expect(idMatcher([])).toBeNull();
    expect(idMatcher(['short'])).toBeNull();
  });
  it('finds an identifier in a binary file by its bytes, in any case', () => {
    const id = 'abcdef0123456789abcdef0123456789';
    expect(checkStage(makeDist('staging', { 'img/a.webp': `\u00ff\u0000RIFF${id.toUpperCase()}` }), 'staging', [id])).toContain('an identifier ships in client/img/a.webp');
  });
  it('fails the Worker config: workers.dev, previews, routes, room paths, account id', () => {
    const fails = checkStage(makeDist('staging', {}, {
      workers_dev: true, preview_urls: undefined, routes: [{ pattern: 'onewishdubplate.studionephele.com', custom_domain: true }],
      assets: { run_worker_first: ['/room/*'] }, account_id: 'x',
    }), 'staging');
    expect(fails).toEqual(expect.arrayContaining([
      'workers_dev must be false', 'preview_urls must be false',
      'routes [{"pattern":"onewishdubplate.studionephele.com","custom_domain":true}], want only staging-onewishdubplate.studionephele.com as a custom domain',
      'assets.run_worker_first lacks /room', 'the Worker config must not carry account_id',
    ]));
  });
  it('fails a Worker named for the other stage', () => {
    expect(checkStage(makeDist('staging', {}, { name: 'onewishdubplate' }), 'staging'))
      .toContain('worker name onewishdubplate, want onewishdubplate-staging');
  });
  it('reads the Worker config from the path it is given (a static build writes it into client/)', () => {
    const dist = makeDist('staging');
    const alt = join(dist, 'client', 'wrangler.json');
    writeFileSync(alt, JSON.stringify({ name: 'onewishdubplate-staging', workers_dev: true }));
    expect(checkStage(dist, 'staging', [], alt)).toContain('workers_dev must be false');
    expect(checkStage(dist, 'staging', [], join(dist, 'nope.json'))).toContain('missing Worker config nope.json');
  });
  it('keeps each stage on its own D1 database', () => {
    const db = (database_name: string) => ({ d1_databases: [{ binding: 'DB', database_name, database_id: FIXTURE_IDS.d1.staging }] });
    expect(checkStage(makeDist('staging', {}, db(D1_NAMES.production)), 'staging'))
      .toContain('d1 database_name onewishdubplate-room, want onewishdubplate-room-staging');
    expect(checkStage(makeDist('staging', {}, db(D1_NAMES.staging)), 'staging')).toEqual([]);
    expect(checkStage(makeDist('production', {}, db(D1_NAMES.staging)), 'production'))
      .toContain('d1 database_name onewishdubplate-room-staging, want onewishdubplate-room');
    expect(checkStage(makeDist('staging', {}, { d1_databases: [] }), 'staging')).toEqual(['the Worker needs exactly one D1 binding, DB']);
  });
  // Anything the static build puts under a room-like first segment, in any case, would be served without the Worker
  // (security review, C.9); private/ stays refused at any depth.
  it.each(['room.html', 'room.pdf', 'Room/x.html', 'ROOM/index.html', 'room-cv.pdf', 'rooms/a.html', 'private/a.html', 'x/private/b.json'])(
    'refuses to ship the room-like or private client path %s', (p) => {
      expect(checkStage(makeDist('staging', { [p]: 'x' }), 'staging')).toContain(`must not ship: client/${p}`);
    });
  it.each(['privacy/index.html', '_astro/Room.abc.css', 'work/rooms-notes.txt', 'films/the-room.html'])(
    'still ships %s (room only as part of a deeper or other name)', (p) => {
      expect(checkStage(makeDist('staging', { [p]: 'x' }), 'staging')).toEqual([]);
    });
  it.each([
    [['/room', '/room/*', '/api/*', '!/room/*'], 'assets.run_worker_first carries "!/room/*"; want exactly /room and /room/* and /api/*'],
    [['/room', '/room/*', '/api/*', '/*'], 'assets.run_worker_first carries "/*"; want exactly /room and /room/* and /api/*'],
    [['/room', '/room/*', '/api/*', '/room'], 'assets.run_worker_first repeats an entry; want exactly /room and /room/* and /api/*'],
  ])('requires run_worker_first to be exactly the room paths: %j', (first, fail) => {
    expect(checkStage(makeDist('staging', {}, { assets: { run_worker_first: first } }), 'staging')).toContain(fail);
  });
  it('accepts the room paths in either order', () => {
    expect(checkStage(makeDist('staging', {}, { assets: { directory: '../client', run_worker_first: ['/api/*', '/room/*', '/room'] } }), 'staging')).toEqual([]);
  });
  // Where the assets come from : only dist/client, never a Workers Sites bucket, and no
  // _redirects rule that could answer a room path (or a //-prefixed one) before the Worker sees it.
  it.each([
    ['missing', undefined],
    ['the dist itself', '..'],
    ['the server folder', '.'],
    ['another folder', '../public'],
    ['an absolute path elsewhere', '/tmp'],
    ['not a string', 7],
  ])('requires assets.directory to be dist/client: %s', (_, directory) => {
    expect(checkStage(makeDist('staging', {}, { assets: { directory, run_worker_first: ROOM_PATHS } }), 'staging'))
      .toContain('assets.directory must be dist/client');
  });
  it('accepts assets.directory written any way that resolves to dist/client', () => {
    const dist = makeDist('staging');
    for (const directory of ['../client', '../client/', './../client', join(dist, 'client')])
      expect(checkStage(makeDist('staging', {}, { assets: { directory, run_worker_first: ROOM_PATHS } }, dist), 'staging')).toEqual([]);
  });
  it('resolves assets.directory from the folder of the config it reads (a static build writes it into client/)', () => {
    const dist = makeDist('staging');
    const w = JSON.parse(readFileSync(join(dist, 'server', 'wrangler.json'), 'utf8'));
    const alt = join(dist, 'client', 'wrangler.json');
    writeFileSync(alt, JSON.stringify({ ...w, assets: { ...w.assets, directory: '.' } }));
    expect(checkStage(dist, 'staging', [], alt)).not.toContain('assets.directory must be dist/client');
    writeFileSync(alt, JSON.stringify({ ...w, assets: { ...w.assets, directory: './client' } }));
    expect(checkStage(dist, 'staging', [], alt)).toContain('assets.directory must be dist/client');
  });
  it('refuses a Workers Sites (site) key', () => {
    expect(checkStage(makeDist('staging', {}, { site: { bucket: './dist/client' } }), 'staging')).toContain('the Worker config must not carry a site key (Workers Sites)');
  });
  // The app uses no _redirects, and a splat (/*, /:a/cv) could cover a room spelling before the Worker sees it, so
  // any _redirects file is refused, whatever it holds (round-3 review).
  it.each(['/room /work 301\n', '/* /x 302\n', '/:a/cv /x 301\n', '# only a comment\n', '/old /new 301\n', ''])(
    'refuses any _redirects file: %j', (rules) => {
      expect(checkStage(makeDist('staging', { _redirects: rules }), 'staging')).toContain('client/_redirects must not ship (the app uses none)');
    });
  it('passes without a _redirects file', () => expect(checkStage(makeDist('staging'), 'staging')).toEqual([]));
  it.each(['Private/a.html', 'x/PRIVATE/b.json', 'x/Room/y.html'])('refuses a private or room segment in any case: %s', (p) => {
    expect(checkStage(makeDist('staging', { [p]: 'x' }), 'staging')).toContain(`must not ship: client/${p}`);
  });
  it('treats a run_worker_first that is not a list as missing all the room paths', () => {
    expect(checkStage(makeDist('staging', {}, { assets: { run_worker_first: true } }), 'staging'))
      .toEqual(expect.arrayContaining(['assets.run_worker_first lacks /room', 'assets.run_worker_first lacks /room/*', 'assets.run_worker_first lacks /api/*']));
  });
});

describe('check-stage.ts as a command', () => {
  const tools = fileURLToPath(new URL('.', import.meta.url));
  /** The stage's expectation as the deploy's environment carries it (op run), from the fixture's values. */
  const stageEnv = (stage: string): Record<string, string> => stage === 'staging'
    ? { OWD_D1_ID_STAGING: FIXTURE_IDS.d1.staging, OWD_TEAM_DOMAIN: FIXTURE_IDS.team, OWD_POLICY_AUD_STAGING: FIXTURE_IDS.aud.staging, OWD_POLICY_AUD: FIXTURE_IDS.aud.production }
    : { OWD_D1_ID: FIXTURE_IDS.d1.production, OWD_TEAM_DOMAIN: FIXTURE_IDS.team, OWD_POLICY_AUD: FIXTURE_IDS.aud.production, OWD_POLICY_AUD_STAGING: FIXTURE_IDS.aud.staging };
  const without = (env: Record<string, string>, key: string) => Object.fromEntries(Object.entries(env).filter(([k]) => k !== key));
  const clean = () => {
    const e = { ...process.env } as Record<string, string | undefined>;
    for (const k of Object.keys(e)) if (k.startsWith('OWD_')) delete e[k];
    return e;
  };
  const run = (script: string, stage: string, dist: string, extra: Record<string, string | undefined> | null = stageEnv(stage)) =>
    spawnSync(process.execPath, [script, stage], { env: { ...clean(), ...(extra ?? {}), OWD_DIST: dist }, encoding: 'utf8' });
  const linked = () => {
    const link = join(mkdtempSync(join(tmpdir(), 'owd-link-')), 'tools-link');
    symlinkSync(tools, link);
    return join(link, 'check-stage.ts');
  };

  it('passes a good build and prints the pass line', () => {
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging').dist);
    expect([r.status, r.stdout]).toEqual([0, 'stage check passed (staging; 4 identifier value(s) checked)\n']);
  });
  it('exits 1 on a bad build, run directly', () => {
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging', { '.env': 'x' }).dist);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('must not ship: client/.env');
  });
  it('exits 1 on a bad build, run through a symlinked directory', () => {
    const r = run(linked(), 'staging', makeProject('staging', { '.env': 'x' }).dist);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('stage check FAILED (staging)');
  });
  it.each(['staging', 'production'] as const)('fails closed when the %s stage has no expectation in the environment', (stage) => {
    const r = run(join(tools, 'check-stage.ts'), stage, makeProject(stage).dist, null);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`the ${stage} stage needs its D1 id, team domain and audience in the environment (missing: ${stage === 'staging' ? 'd1Id, teamDomain, policyAud' : 'd1Id, teamDomain, policyAud, otherAud'})`);
  });
  it('fails closed when only part of the expectation is set', () => {
    const partial = without(stageEnv('staging'), 'OWD_TEAM_DOMAIN');
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging').dist, partial);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('(missing: teamDomain)');
  });
  it("fails a staging build carrying production's audience or database, and a production build carrying staging's", () => {
    const script = join(tools, 'check-stage.ts');
    const a = run(script, 'staging', makeProject('staging', {}, { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.production } }).dist);
    expect(a.status).toBe(1);
    expect(a.stderr).toContain('vars.POLICY_AUD is not the staging audience');
    const b = run(script, 'staging', makeProject('staging', {}, { d1_databases: [{ binding: 'DB', database_name: 'onewishdubplate-room-staging', database_id: FIXTURE_IDS.d1.production }] }).dist);
    expect(b.stderr).toContain('d1 database_id is not the staging database');
    const c = run(script, 'production', makeProject('production', {}, { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging } }).dist);
    expect(c.status).toBe(1);
    expect(c.stderr).toContain('vars.POLICY_AUD is not the production audience');
  });
  it("a production stage needs staging's audience too, and a staging stage does not need production's", () => {
    const script = join(tools, 'check-stage.ts');
    const noOther = without(stageEnv('production'), 'OWD_POLICY_AUD_STAGING');
    const p = run(script, 'production', makeProject('production').dist, noOther);
    expect(p.status).toBe(1);
    expect(p.stderr).toContain('(missing: otherAud)');
    const noProd = without(stageEnv('staging'), 'OWD_POLICY_AUD');
    expect(run(script, 'staging', makeProject('staging').dist, noProd).status).toBe(0);
  });
  it.each(['staging', 'production'] as const)("fails the %s stage when the two stages' audiences are the same", (stage) => {
    const same = { OWD_POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_POLICY_AUD_STAGING: ` ${FIXTURE_IDS.aud.staging.toUpperCase()}\n` };
    const r = run(join(tools, 'check-stage.ts'), stage, makeProject(stage, {}, { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging } }).dist, { ...stageEnv(stage), ...same });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("the two stages' audiences must differ");
  });
  it('fails when both audiences are set and equal even if only one stage is being checked and neither is missing', () => {
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging').dist, { ...stageEnv('staging'), OWD_POLICY_AUD: FIXTURE_IDS.aud.staging });
    expect(r.stderr).toContain("the two stages' audiences must differ");
  });
  it("reads the team the way gen-wrangler writes it: a URL, a bare name or any case", () => {
    for (const team of ['https://Fixture.cloudflareaccess.com/', 'FIXTURE', 'fixture']) {
      const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging').dist, { ...stageEnv('staging'), OWD_TEAM_DOMAIN: team });
      expect(r.status, r.stderr).toBe(0);
    }
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging').dist, { ...stageEnv('staging'), OWD_TEAM_DOMAIN: 'other' });
    expect(r.stderr).toContain("vars.TEAM_DOMAIN is not this account's team");
  });
  // A bare team name is ordinary page text; only the team's Access host is an identifier.
  it('checks the team as its Access host, so a bare team name in the environment does not block ordinary text', () => {
    const vars = { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging } };
    const env = { ...stageEnv('staging'), OWD_TEAM_DOMAIN: 'fixture' };
    const page = (text: string) => ({ 'work/index.html': `<html><body>${text}</body></html>` });
    const ok = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging', page('a fixture of the stage'), vars).dist, env);
    expect(ok.status, ok.stderr).toBe(0);
    const bad = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging', page(`https://${FIXTURE_IDS.team}/`), vars).dist, env);
    expect(bad.stderr).toContain('an identifier ships in client/work/index.html');
  });
  // One identifier list (tools/ids.ts): an env value in any case or padded with space is still found, in any case.
  it.each([
    ['upper case and padded in the environment', '  ABCDEF0123456789ABCDEF0123456789 \n', 'abcdef0123456789abcdef0123456789'],
    ['upper case in the file', 'abcdef0123456789abcdef0123456789', 'const a="ABCDEF0123456789ABCDEF0123456789"'],
  ])('finds an identifier %s', (_, envValue, text) => {
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging', { '_astro/a.js': text }).dist, { ...stageEnv('staging'), CLOUDFLARE_ACCOUNT_ID: envValue });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('an identifier ships in client/_astro/a.js');
  });
  it("finds the other stage's audience given upper case and padded", () => {
    const aud = 'd'.repeat(64);
    const r = run(join(tools, 'check-stage.ts'), 'staging', makeProject('staging', { 'x.txt': `aud ${aud}` }).dist, { ...stageEnv('staging'), OWD_POLICY_AUD: ` ${aud.toUpperCase()}\r\n` });
    expect(r.stderr).toContain('an identifier ships in client/x.txt');
  });
  it('exits 1 when no deploy redirect points into the dist', () => {
    const { root, dist } = makeProject('staging');
    writeFileSync(join(root, '.wrangler', 'deploy', 'config.json'), JSON.stringify({ configPath: '../../elsewhere/wrangler.json' }));
    expect(run(join(tools, 'check-stage.ts'), 'staging', dist).status).toBe(1);
  });
  it('gen-wrangler.ts also runs through a symlinked directory', () => {
    const out = mkdtempSync(join(tmpdir(), 'owd-out-'));
    const b = spawnSync(process.execPath, [join(dirname(linked()), 'gen-wrangler.ts'), join(out, 'wrangler.stage.jsonc')], { encoding: 'utf8' });
    expect(b.status).toBe(0);
    expect(readFileSync(join(out, 'wrangler.stage.jsonc'), 'utf8')).toContain('"name": "onewishdubplate"');
  });
});

describe('the room bindings', () => {
  const expectFor = (stage: 'staging' | 'production') => ({
    d1Id: FIXTURE_IDS.d1[stage], teamDomain: FIXTURE_IDS.team, policyAud: FIXTURE_IDS.aud[stage],
    otherAud: FIXTURE_IDS.aud[stage === 'staging' ? 'production' : 'staging'],
  });
  it('passes the stage with its own D1, team and audience', () => {
    for (const s of ['staging', 'production'] as const) expect(checkStage(makeDist(s), s, [], undefined, { expect: expectFor(s) })).toEqual([]);
  });
  it('passes the kill switch at 0 or 1', () => {
    for (const v of ['0', '1']) {
      const vars = { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_ROOM_OPEN: v };
      expect(checkStage(makeDist('staging', {}, { vars }), 'staging', [], undefined, { expect: expectFor('staging') })).toEqual([]);
    }
  });
  it('passes a config that carries the cap vars as whole numbers, 0 included', () => {
    const vars = { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_CAP_READINGS_VISITOR: '1', OWD_CAP_READINGS_ALL: '10', OWD_CAP_CREDITS_DAY: '0', OWD_CAP_CREDITS_MONTH: '2000' };
    expect(checkStage(makeDist('staging', {}, { vars }), 'staging', [], undefined, { expect: expectFor('staging') })).toEqual([]);
  });
  it.each([
    ['no D1 binding', { d1_databases: [] }, 'the Worker needs exactly one D1 binding, DB'],
    ["the other stage's database", { d1_databases: [{ binding: 'DB', database_name: 'onewishdubplate-room-staging', database_id: FIXTURE_IDS.d1.production }] }, 'd1 database_id is not the staging database'],
    ['a team that is not Access', { vars: { TEAM_DOMAIN: 'studionephele.com', POLICY_AUD: FIXTURE_IDS.aud.staging } }, 'vars.TEAM_DOMAIN is not a <team>.cloudflareaccess.com host'],
    ['another team', { vars: { TEAM_DOMAIN: 'other.cloudflareaccess.com', POLICY_AUD: FIXTURE_IDS.aud.staging } }, "vars.TEAM_DOMAIN is not this account's team"],
    ['no audience', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team } }, 'vars.POLICY_AUD is not an Access audience tag'],
    ["production's audience on staging", { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.production } }, 'vars.POLICY_AUD is not the staging audience'],
    ['a cap that is not a number', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_CAP_CREDITS_DAY: 'lots' } }, 'vars.OWD_CAP_CREDITS_DAY is not a whole number'],
    ["the other stage's clip prefix", { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_ROOM_PREFIX: 'onewishdubplate/room/' } }, 'vars.OWD_ROOM_PREFIX must be onewishdubplate/room-staging/ for staging'],
    ['a clip prefix of its own', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_ROOM_PREFIX: 'onewishdubplate/' } }, 'vars.OWD_ROOM_PREFIX must be onewishdubplate/room-staging/ for staging'],
    ['no clip prefix', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_ROOM_PREFIX: undefined } }, 'vars.OWD_ROOM_PREFIX must be onewishdubplate/room-staging/ for staging'],
    ['source maps uploaded', { upload_source_maps: true }, 'upload_source_maps must be false'],
    ['source maps left unset', { upload_source_maps: undefined }, 'upload_source_maps must be false'],
    ['source maps as a string', { upload_source_maps: 'false' }, 'upload_source_maps must be false'],
    ['a calls cap that is not a number', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_CAP_CALLS_DAY: '2.5' } }, 'vars.OWD_CAP_CALLS_DAY is not a whole number'],
    ['the test keys', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, LOCAL_ACCESS_JWKS: '{}' } }, 'vars carry the local test keys'],
    ['no R2 binding', { r2_buckets: [] }, 'the Worker needs exactly one R2 binding, MEDIA to stilldrawn-media'],
    ['another bucket', { r2_buckets: [{ binding: 'MEDIA', bucket_name: 'other-bucket' }] }, 'the Worker needs exactly one R2 binding, MEDIA to stilldrawn-media'],
    ['a second bucket', { r2_buckets: [{ binding: 'MEDIA', bucket_name: 'stilldrawn-media' }, { binding: 'X', bucket_name: 'x' }] }, 'the Worker needs exactly one R2 binding, MEDIA to stilldrawn-media'],
    ['no cron', { triggers: {} }, 'triggers.crons [], want ["*/15 * * * *"]'],
    ['another cron', { triggers: { crons: ['* * * * *'] } }, 'triggers.crons ["* * * * *"], want ["*/15 * * * *"]'],
    ['a kill switch that is not 0 or 1', { vars: { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, OWD_ROOM_OPEN: 'yes' } }, 'vars.OWD_ROOM_OPEN is not 0 or 1'],
  ])('fails %s', (_n, wrangler, msg) => {
    expect(checkStage(makeDist('staging', {}, wrangler), 'staging', [], undefined, { expect: expectFor('staging') })).toContain(msg);
  });
  it.each(['entry.mjs.map', 'chunks/a.mjs.map', 'sub/B.MAP'])('fails a server build that emitted a source map (%s)', (name) => {
    const dist = makeDist('staging');
    mkdirSync(dirname(join(dist, 'server', name)), { recursive: true });
    writeFileSync(join(dist, 'server', name), '{"version":3}');
    expect(checkStage(dist, 'staging', [], undefined, { expect: expectFor('staging') })).toContain(`must not ship: ${join('server', name)}`);
  });
  it('fails a source map beside a Worker config that sits outside dist/server', () => {
    const dist = makeDist('staging');
    mkdirSync(join(dist, 'worker'), { recursive: true });
    writeFileSync(join(dist, 'worker', 'wrangler.json'), readFileSync(join(dist, 'server', 'wrangler.json')));
    writeFileSync(join(dist, 'worker', 'entry.mjs'), 'export default {};');
    writeFileSync(join(dist, 'worker', 'entry.mjs.map'), '{}');
    expect(checkStage(dist, 'staging', [], join(dist, 'worker', 'wrangler.json'), { expect: expectFor('staging') })).toContain(`must not ship: ${join('worker', 'entry.mjs.map')}`);
  });
  it('fails a build whose server code still holds the local key path', () => {
    const dist = makeDist('staging');
    writeFileSync(join(dist, 'server', 'entry.mjs'), 'if (x) env.LOCAL_ACCESS_JWKS;');
    expect(checkStage(dist, 'staging', [], undefined, { expect: expectFor('staging') })).toContain('the local key path ships in server/entry.mjs');
  });
  it.each(['LOCAL_ANTHROPIC_BASE', 'LOCAL_RUNWAY_BASE'])('fails a build whose server code still holds the fake-upstream override %s', (name) => {
    const dist = makeDist('staging');
    writeFileSync(join(dist, 'server', 'entry.mjs'), `if (LOCAL) base = env.${name};`);
    expect(checkStage(dist, 'staging', [], undefined, { expect: expectFor('staging') })).toContain(`a local-only upstream override (${name}) ships in server/entry.mjs`);
  });
  it("fails a build that still holds the fake Runway's output address, and a var that sets either override", () => {
    const dist = makeDist('staging');
    writeFileSync(join(dist, 'server', 'entry.mjs'), "const FAKE='https://runway-output.test/';");
    expect(checkStage(dist, 'staging')).toContain('a local-only upstream override (runway-output.test) ships in server/entry.mjs');
    for (const k of ['LOCAL_ANTHROPIC_BASE', 'LOCAL_RUNWAY_BASE']) {
      const vars = { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, [k]: 'http://127.0.0.1:9' };
      expect(checkStage(makeDist('staging', {}, { vars }), 'staging')).toContain(`vars carry the local-only override ${k}`);
    }
  });
  it('requires a UUID database id', () => {
    for (const id of ['x', '', '22222222222242228222222222222222']) {
      expect(checkStage(makeDist('staging', {}, { d1_databases: [{ binding: 'DB', database_name: 'onewishdubplate-room-staging', database_id: id }] }), 'staging'))
        .toContain('d1 database_id is not a UUID');
    }
    expect(checkStage(makeDist('staging', {}, { d1_databases: [{ binding: 'DB', database_name: 'onewishdubplate-room-staging' }] }), 'staging'))
      .toContain('d1 database_id is not a UUID');
  });
  it('looks for the local key path in the code next to the Worker config, wherever the build put it', () => {
    const dist = makeDist('staging');
    mkdirSync(join(dist, 'worker', 'chunks'), { recursive: true });
    writeFileSync(join(dist, 'worker', 'chunks', 'a.js'), 'x = env.LOCAL_ACCESS_JWKS');
    const alt = join(dist, 'worker', 'wrangler.json');
    writeFileSync(alt, readFileSync(join(dist, 'server', 'wrangler.json')));
    const fails = checkStage(dist, 'staging', [], alt);
    expect(fails).toContain('the local key path ships in worker/chunks/a.js');
  });
  it('fails when there is no server code to look in', () => {
    const dist = makeDist('staging');
    rmSync(join(dist, 'server', 'entry.mjs'));
    expect(checkStage(dist, 'staging')).toContain('no server code found to check');
    writeFileSync(join(dist, 'server', 'notes.txt'), 'x');
    expect(checkStage(dist, 'staging')).toContain('no server code found to check');
  });
  it.each(SECRET_NAMES)('fails a config whose vars carry the secret %s, naming it and never its value', (name) => {
    const vars = { TEAM_DOMAIN: FIXTURE_IDS.team, POLICY_AUD: FIXTURE_IDS.aud.staging, [name]: 'not-a-real-value-0000' };
    const fails = checkStage(makeDist('staging', {}, { vars }), 'staging');
    expect(fails).toEqual([`vars carry the secret ${name}`]);
  });
  it('fails a build that carries the e2e vars file', () => {
    const dist = makeDist('staging');
    writeFileSync(join(dist, 'server', '.dev.vars'), 'x');
    expect(checkStage(dist, 'staging')).toContain('must not ship: server/.dev.vars');
  });
  it('compares the audience and team case-insensitively and ignoring surrounding space', () => {
    const e = expectFor('staging');
    expect(checkStage(makeDist('staging'), 'staging', [], undefined, { expect: { ...e, teamDomain: ` ${FIXTURE_IDS.team.toUpperCase()} `, policyAud: ` ${FIXTURE_IDS.aud.staging.toUpperCase()}\n` } })).toEqual([]);
  });
});
