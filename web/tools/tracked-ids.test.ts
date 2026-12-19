import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ALLOW_FILE, readHistoryExclude, trackedIdHits } from './tracked-ids.ts';

const ENV = {
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  OWD_D1_ID: '11111111-2222-4333-8444-555555555555',
  OWD_D1_ID_STAGING: '66666666-7777-4888-8999-aaaaaaaaaaaa',
  OWD_POLICY_AUD: 'b'.repeat(64),
  OWD_POLICY_AUD_STAGING: 'c'.repeat(64),
  OWD_TEAM_DOMAIN: 'https://Fixture-Team/',
};
const TEAM_HOST = 'fixture-team.cloudflareaccess.com';
const ALL_VALUES = Object.values(ENV).slice(0, 5);

/** A temp git repository; `files` are added to the index (tracked), `loose` are left untracked. */
function repo(files: Record<string, string | Buffer> = {}, loose: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'owd-ids-'));
  spawnSync('git', ['init', '-q', dir]);
  writeFileSync(join(dir, 'README.md'), 'nothing to see\n');
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), body);
  }
  spawnSync('git', ['-C', dir, 'add', '-A']);
  for (const [name, body] of Object.entries(loose)) writeFileSync(join(dir, name), body);
  return dir;
}

const git = (dir: string, ...a: string[]) => {
  const r = spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr}`);
};
const commit = (dir: string, m = 'x') => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', m); };

// Not only the working tree (security review 2, C.9): the index and every commit are public once pushed.
describe('trackedIdHits looks beyond the working tree', () => {
  const site = (path: string) => [{ label: 'site', path }];
  it('finds an id committed at HEAD but edited out of the working tree', () => {
    const dir = repo({ 'a.md': `id ${ENV.OWD_D1_ID}\n` });
    commit(dir);
    writeFileSync(join(dir, 'a.md'), 'nothing\n');
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id that is only staged', () => {
    const dir = repo();
    commit(dir);
    writeFileSync(join(dir, 'b.md'), `aud ${ENV.OWD_POLICY_AUD}\n`);
    git(dir, 'add', 'b.md');
    writeFileSync(join(dir, 'b.md'), 'nothing\n');
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id that is only in history', () => {
    const dir = repo({ 'c.md': `account ${ENV.CLOUDFLARE_ACCOUNT_ID}\n` });
    commit(dir, 'one');
    writeFileSync(join(dir, 'c.md'), 'nothing\n');
    commit(dir, 'two');
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id on a branch other than the one checked out', () => {
    const dir = repo();
    commit(dir, 'base');
    git(dir, 'checkout', '-q', '-b', 'side');
    writeFileSync(join(dir, 'd.md'), `id ${ENV.OWD_D1_ID_STAGING}\n`);
    commit(dir, 'side');
    git(dir, 'checkout', '-q', '-');
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id in a file holding a NUL byte, in the working tree and in a commit', () => {
    const body = Buffer.concat([Buffer.from('bin\0ary '), Buffer.from(ENV.OWD_POLICY_AUD_STAGING)]);
    expect(trackedIdHits(ENV, site(repo({ 'x.bin': body })))).toEqual(['site']);
    const dir = repo({ 'y.bin': body });
    commit(dir);
    git(dir, 'rm', '-q', 'y.bin');
    commit(dir);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  // Messages are published with the commits (round-3 review): commit messages, annotated tag messages and notes.
  it('finds an id only in a commit message, in any case', () => {
    const dir = repo();
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', `deploy note\n\nused ${ENV.OWD_D1_ID.toUpperCase()}`);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id only in an annotated tag message', () => {
    const dir = repo();
    commit(dir);
    git(dir, 'tag', '-a', 'v1', '-m', `release with ${ENV.OWD_POLICY_AUD}`);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id only in a git note', () => {
    const dir = repo();
    commit(dir);
    git(dir, 'notes', 'add', '-m', `account ${ENV.CLOUDFLARE_ACCOUNT_ID}`);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  // Ref names and people fields are published too (round-4 review).
  it('finds an id in a branch name', () => {
    const dir = repo();
    commit(dir);
    git(dir, 'branch', `deploy-${ENV.OWD_D1_ID_STAGING}`);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id in an author email, in any case', () => {
    const dir = repo();
    git(dir, 'add', '-A');
    const r = spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false',
      'commit', '-q', '-m', 'x', `--author=Someone <${ENV.CLOUDFLARE_ACCOUNT_ID.toUpperCase()}@example.invalid>`], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('finds an id in a committer name', () => {
    const dir = repo();
    git(dir, 'add', '-A');
    const r = spawnSync('git', ['-C', dir, '-c', `user.name=bot ${ENV.OWD_POLICY_AUD_STAGING}`, '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false',
      'commit', '-q', '-m', 'x', '--author=A <a@example.invalid>'], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    expect(trackedIdHits(ENV, site(dir))).toEqual(['site']);
  });
  it('never prints a message it read', () => {
    const dir = repo();
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', `secret-place ${ENV.OWD_D1_ID}`);
    const script = fileURLToPath(new URL('./tracked-ids.ts', import.meta.url));
    const base = { ...process.env } as Record<string, string | undefined>;
    for (const k of ['GIT_DIR', 'GIT_WORK_TREE']) delete base[k];
    const r = spawnSync(process.execPath, [script, dir], { env: { ...base, ...ENV }, encoding: 'utf8' });
    expect(r.status).toBe(1);
    for (const v of [ENV.OWD_D1_ID, 'secret-place']) expect(r.stdout + r.stderr).not.toContain(v);
  });
  it('is clean across the working tree, the index and history when no id was ever committed', () => {
    const dir = repo({ 'a.md': 'one\n' });
    commit(dir);
    writeFileSync(join(dir, 'a.md'), 'two\n');
    commit(dir);
    writeFileSync(join(dir, 'loose.txt'), ENV.OWD_D1_ID);
    expect(trackedIdHits(ENV, site(dir))).toEqual([]);
  });
  it('searches a long history in batches', () => {
    const dir = repo();
    for (let i = 0; i < 5; i++) { writeFileSync(join(dir, 'n.md'), `${i}\n`); commit(dir, String(i)); }
    writeFileSync(join(dir, 'n.md'), `id ${ENV.OWD_D1_ID}\n`);
    commit(dir, 'id');
    writeFileSync(join(dir, 'n.md'), 'gone\n');
    commit(dir, 'gone');
    expect(trackedIdHits(ENV, site(dir), 2)).toEqual(['site']);
  });
});

describe('trackedIdHits', () => {
  it('is clean when no tracked file holds a value', () => {
    expect(trackedIdHits(ENV, [{ label: 'site', path: repo({ 'src/a.ts': 'const x = 1;\n' }) }])).toEqual([]);
  });
  it.each(ALL_VALUES.map((v, i) => [i, v]))('finds value %i in a tracked file', (_, v) => {
    expect(trackedIdHits(ENV, [{ label: 'site', path: repo({ 'docs/note.md': `id: ${v}\n` }) }])).toEqual(['site']);
  });
  it('finds a value given upper case and padded in the environment (one list, tools/ids.ts)', () => {
    const env = { ...ENV, OWD_POLICY_AUD: ` ${ENV.OWD_POLICY_AUD.toUpperCase()}\r\n` };
    expect(trackedIdHits(env, [{ label: 'site', path: repo({ 'a.txt': ENV.OWD_POLICY_AUD }) }])).toEqual(['site']);
  });
  it('finds a value whatever its case', () => {
    expect(trackedIdHits(ENV, [{ label: 'site', path: repo({ 'a.txt': ENV.OWD_D1_ID.toUpperCase() }) }])).toEqual(['site']);
  });
  it('a tracked team host is not a hit: the host is public', () => {
    expect(trackedIdHits(ENV, [{ label: 'site', path: repo({ 'a.txt': `${TEAM_HOST}\nFIXTURE-TEAM.CloudflareAccess.com\nhttps://Fixture-Team/\n` }) }])).toEqual([]);
  });
  it('ignores an untracked file', () => {
    expect(trackedIdHits(ENV, [{ label: 'site', path: repo({}, { 'loose.txt': ENV.CLOUDFLARE_ACCOUNT_ID }) }])).toEqual([]);
  });
  it('ignores a value shorter than 8 characters', () => {
    expect(trackedIdHits({ ...ENV, OWD_POLICY_AUD: 'abc' }, [{ label: 'site', path: repo({ 'a.txt': 'abc abc' }) }])).toEqual([]);
  });
  it('names each repo that has a hit, by its label', () => {
    const clean = repo();
    const dirty = repo({ 'tools/x.env': `OWD_D1_ID_STAGING=${ENV.OWD_D1_ID_STAGING}\n` });
    expect(trackedIdHits(ENV, [{ label: 'site', path: clean }, { label: 'hub', path: dirty }])).toEqual(['hub']);
    expect(trackedIdHits(ENV, [{ label: 'site', path: dirty }, { label: 'hub', path: dirty }])).toEqual(['site', 'hub']);
  });
  it('fails closed: nothing to look for, or a path that is not a repository', () => {
    expect(() => trackedIdHits({}, [{ label: 'site', path: repo() }])).toThrow(/no identifier in the environment/);
    expect(() => trackedIdHits(ENV, [{ label: 'site', path: mkdtempSync(join(tmpdir(), 'owd-norepo-')) }])).toThrow(/search of site's tracked files failed/);
  });
});

describe('tracked-ids.ts on the command line', () => {
  const script = fileURLToPath(new URL('./tracked-ids.ts', import.meta.url));
  const base = { ...process.env } as Record<string, string | undefined>;
  for (const k of [...Object.keys(ENV), 'GIT_DIR', 'GIT_WORK_TREE']) delete base[k];
  const cli = (paths: string[], env: Record<string, string> = ENV) =>
    spawnSync(process.execPath, [script, ...paths], { env: { ...base, ...env }, encoding: 'utf8' });
  it('exits 1 naming the label, never the value or the file', () => {
    const r = cli([repo({ 'team.md': `team: ${TEAM_HOST}\n` }), repo({ 'secret-place.md': `team: ${TEAM_HOST}\naccount ${ENV.CLOUDFLARE_ACCOUNT_ID}\n` })]);
    expect(r.status).toBe(1);
    expect(r.stderr).toBe('an identifier is in a tracked file, the index or the history (files or messages) of hub\n');
    for (const v of [...ALL_VALUES, 'secret-place']) expect(r.stdout + r.stderr).not.toContain(v);
  });
  it('exits 0 when both repos are clean', () => {
    const r = cli([repo(), repo({}, { 'loose.txt': ENV.OWD_D1_ID })]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe('tracked files, index, history and messages clean of identifiers: site, hub\n');
  });
  it('exits 1 with nothing to look for, and 2 for a wrong number of repos', () => {
    expect(cli([repo()], {}).status).toBe(1);
    expect(cli([]).status).toBe(2);
    expect(cli([repo(), repo(), repo()]).status).toBe(2);
  });
});

describe('the hub history exception', () => {
  const hub = (path: string, historyExclude: string[]) => [{ label: 'hub', path, historyExclude }];
  const removedLater = () => {
    const dir = repo({ 'drafts/a.md': `account ${ENV.CLOUDFLARE_ACCOUNT_ID}\n`, 'b.md': 'fine\n' });
    commit(dir);
    git(dir, 'rm', '-q', 'drafts/a.md');
    commit(dir);
    return dir;
  };
  it('skips a listed path in old commits', () => {
    expect(trackedIdHits(ENV, hub(removedLater(), ['drafts/a.md']))).toEqual([]);
  });
  it('still finds the id in history when the list names another path', () => {
    expect(trackedIdHits(ENV, hub(removedLater(), ['drafts/other.md']))).toEqual(['hub']);
  });
  it('still finds a listed path that is back in the working tree or the index', () => {
    const dir = removedLater();
    mkdirSync(join(dir, 'drafts'), { recursive: true });
    writeFileSync(join(dir, 'drafts', 'a.md'), `account ${ENV.CLOUDFLARE_ACCOUNT_ID}\n`);
    git(dir, 'add', 'drafts/a.md');
    expect(trackedIdHits(ENV, hub(dir, ['drafts/a.md']))).toEqual(['hub']);
  });
  it('still finds an id in another file of the same old commit', () => {
    const dir = repo({ 'drafts/a.md': `account ${ENV.CLOUDFLARE_ACCOUNT_ID}\n`, 'drafts/c.md': `d1 ${ENV.OWD_D1_ID}\n` });
    commit(dir);
    git(dir, 'rm', '-q', '-r', 'drafts');
    commit(dir);
    expect(trackedIdHits(ENV, hub(dir, ['drafts/a.md']))).toEqual(['hub']);
  });
  it('reads the list from the hub, ignoring comments and blank lines', () => {
    const dir = repo();
    mkdirSync(join(dir, 'tools'), { recursive: true });
    writeFileSync(join(dir, ALLOW_FILE), '# why\n\ndrafts/a.md  # dated\n');
    expect(readHistoryExclude(dir)).toEqual(['drafts/a.md']);
    expect(readHistoryExclude(repo())).toEqual([]);
  });
});
