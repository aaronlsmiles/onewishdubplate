// Checks that no real identifier sits in a tracked file, the index, any commit's tree, a commit message, note or tag
// message, a ref name, or an author or committer (read in-process, never printed). The identifier scan has no pattern for Cloudflare id shapes,
// so this looks for the values themselves: the account id, both D1 ids and both Access audiences, from the environment
// (run it under op run), normalised once in tools/ids.ts. The team host is left out: it is public (Access shows it on every
// login redirect), and the spec's no-commit rule names only these ids. Values shorter than 8 characters are dropped. A value never
// reaches argv or the output: git grep reads the patterns from stdin, and a hit is reported by repo label only.
// Usage: node tools/tracked-ids.ts <site repo> [<hub repo>]   exit 0 clean, 1 a hit or a failed search, 2 usage
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { identifierValues } from './ids.ts';
import { isMain } from './is-main.ts';

/** Labels by position on the command line. */
export const LABELS = ['site', 'hub'];

/** Commits per git grep call: the revisions go on its command line. */
export const REV_BATCH = 500;

function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  // A stray GIT_DIR or GIT_WORK_TREE would point the search at another repository.
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CEILING_DIRECTORIES']) delete env[k];
  return env;
}

/** One fixed-string, case-insensitive git grep (binary files read as text, -a) with the values on stdin; true on a hit.
 *  `where` is [] for the working tree's tracked files, ['--cached'] for the index, or commits. */
function grepHit(path: string, label: string, values: string[], where: string[], what: string, exclude: readonly string[] = []): boolean {
  const spec = exclude.length ? ['--', '.', ...exclude.map((x) => `:(exclude,literal)${x}`)] : [];
  const r = spawnSync('git', ['-C', path, '-c', 'grep.fallbackToNoIndex=false', 'grep', '-F', '-i', '-a', '-z', '-l', '--no-color', '-f', '-', ...where, ...spec], {
    input: `${values.join('\n')}\n`, env: gitEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status === 0) return r.stdout.length > 0;
  if (r.status === 1) return false;
  // stderr is not shown: it could name a file, and nothing here prints what git saw.
  throw new Error(`the search of ${label}'s ${what} failed (git grep exit ${r.status ?? 'signal'})`);
}

/** Every commit reachable from any ref (branches, tags, stashes). */
function allCommits(path: string, label: string): string[] {
  const r = spawnSync('git', ['-C', path, 'rev-list', '--all'], { env: gitEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`the search of ${label}'s history failed (git rev-list exit ${r.status ?? 'signal'})`);
  return r.stdout.split('\n').filter(Boolean);
}

/** The text git publishes beside the trees: every commit message with its notes, every tag's message, every ref's
 *  name, and every commit's author and committer (name and email). Captured here and compared in-process; never
 *  printed. */
const META: readonly (readonly [readonly string[], string])[] = [
  [['log', '--all', '--format=%B%n%N'], 'commit messages'],
  [['for-each-ref', 'refs/tags', '--format=%(contents)'], 'tag messages'],
  [['for-each-ref', '--format=%(refname)'], 'ref names'],
  [['log', '--all', '--format=%an%n%ae%n%cn%n%ce'], 'authors and committers'],
];
function messages(path: string, label: string): string {
  let text = '';
  for (const [args, what] of META) {
    const r = spawnSync('git', ['-C', path, ...args], { env: gitEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`the search of ${label}'s ${what} failed (git exit ${r.status ?? 'signal'})`);
    text += `${r.stdout}\n`;
  }
  return text;
}

/** Whether the repo holds one of the values anywhere git would publish it: a tracked file in the working tree, the
 *  index, any commit's tree, a commit message, note or tag message, a ref name, or an author or committer (security
 *  review 2, rounds 3 and 4, C.9). Untracked
 *  files are not searched. */
function repoHasHit(path: string, label: string, values: string[], batch: number, historyExclude: readonly string[] = []): boolean {
  if (grepHit(path, label, values, [], 'tracked files')) return true;
  if (grepHit(path, label, values, ['--cached'], 'index')) return true;
  const lower = messages(path, label).toLowerCase();
  if (values.some((v) => lower.includes(v.toLowerCase()))) return true;
  const revs = allCommits(path, label);
  for (let i = 0; i < revs.length; i += batch) if (grepHit(path, label, values, revs.slice(i, i + batch), 'history', historyExclude)) return true;
  return false;
}

/** The labels of the repos that hold an identifier. Throws when there is nothing to look for. */
export function trackedIdHits(env: Record<string, string | undefined>, repos: { label: string; path: string; historyExclude?: readonly string[] }[], batch = REV_BATCH): string[] {
  const values = identifierValues(env, { team: false });
  if (!values.length) throw new Error('no identifier in the environment to look for (run under op run)');
  return repos.filter((r) => repoHasHit(r.path, r.label, values, batch, r.historyExclude)).map((r) => r.label);
}

/** The hub's history exceptions: exact paths, one a line (`#` starts a comment), read from the hub's own
 *  ALLOW_FILE so the private hub's paths never sit in this public repo. Only commits' trees skip them: the working tree,
 *  the index and every message are still searched, so a path that comes back into the tree is caught again. */
export const ALLOW_FILE = 'tools/onewishdubplate-tracked-ids-allow.txt';
export function readHistoryExclude(hubPath: string): string[] {
  const file = join(hubPath, ALLOW_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
}

if (isMain(import.meta.url)) {
  const paths = process.argv.slice(2);
  if (paths.length < 1 || paths.length > LABELS.length) {
    console.error('usage: node tools/tracked-ids.ts <site repo> [<hub repo>]');
    process.exit(2);
  }
  try {
    const hits = trackedIdHits(process.env, paths.map((path, i) => ({ label: LABELS[i], path, historyExclude: LABELS[i] === 'hub' ? readHistoryExclude(path) : [] })));
    for (const label of hits) console.error(`an identifier is in a tracked file, the index or the history (files or messages) of ${label}`);
    if (hits.length) process.exit(1);
    console.log(`tracked files, index, history and messages clean of identifiers: ${paths.map((_, i) => LABELS[i]).join(', ')}`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
