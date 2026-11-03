// Prepares the room's local e2e (sub-plan D4a): a fresh RS256 test key (the public JWKS for the Worker in dist/server/.dev.vars, the private key for the
// tests in .wrangler/e2e/key.json), test secrets in no real key's shape, and, for each scenario, a fresh local D1 with every migration, its synthetic
// seed, and the start frame in a local R2. Synthetic data only; it touches no Cloudflare account.
// Usage: node tools/e2e-setup.ts   (the room's Playwright config runs it after `npm run build:e2e`)
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportJWK, generateKeyPair } from 'jose';
import { seedSql } from './e2e-seed.ts';
import { BUCKET, CONFIG, D1_NAME, SERVERS, STATE_DIR, WORKER_NAME } from './e2e-servers.ts';
import { isMain } from './is-main.ts';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const KEY = '.wrangler/e2e/key.json';
export const START_FRAME_KEY = 'onewishdubplate/v1/frames/n010-billed-last.jpg';
/** Test values. None is in the shape of a real key; the banned pattern is invented. */
export const E2E_SECRETS = {
  ANTHROPIC_API_KEY: 'e2e-test-anthropic-not-a-key',
  RUNWAYML_API_SECRET: 'e2e-test-runway-not-a-key',
  OWD_EMAIL_SALT: 'e2e-salt-not-real-0123456789abcdef',
  OWD_BANNED: 'forbiddenword',
} as const;

function wrangler(args: string[]): void {
  const r = spawnSync('npx', ['wrangler', ...args], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, CI: '1' } });
  if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed`);
}

if (isMain(import.meta.url)) {
  const built = join(ROOT, 'dist/server/wrangler.json');
  let name: unknown;
  try { name = JSON.parse(readFileSync(built, 'utf8')).name; } catch { /* missing or unreadable: the same refusal */ }
  if (name !== WORKER_NAME) throw new Error('dist/ is not the e2e build: run npm run build:e2e first');
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  mkdirSync(join(ROOT, '.wrangler/e2e'), { recursive: true });
  writeFileSync(join(ROOT, KEY), JSON.stringify({ ...(await exportJWK(privateKey)), kid: 'e2e', alg: 'RS256' }), { mode: 0o600 });
  chmodSync(join(ROOT, KEY), 0o600);
  const jwks = JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid: 'e2e', alg: 'RS256', use: 'sig' }] });
  const vars = Object.entries(E2E_SECRETS).map(([k, v]) => `${k}=${v}`);
  writeFileSync(join(ROOT, 'dist/server/.dev.vars'), `${vars.join('\n')}\nLOCAL_ACCESS_JWKS='${jwks}'\n`);
  rmSync(join(ROOT, STATE_DIR), { recursive: true, force: true });
  const now = Date.now();
  const frame = join(ROOT, 'e2e/fixtures/start-frame.jpg');
  for (const s of SERVERS) {
    const dir = `${STATE_DIR}/${s.name}`;
    const common = ['--local', '--persist-to', dir, '-c', CONFIG];
    wrangler(['d1', 'migrations', 'apply', D1_NAME, ...common]);
    const sql = seedSql(s.name, () => { throw new Error('no seeded row belongs to a signed-in visitor'); }, now);
    writeFileSync(join(ROOT, `.wrangler/e2e/${s.name}.sql`), sql);
    if (sql.trim()) wrangler(['d1', 'execute', D1_NAME, ...common, '--file', `.wrangler/e2e/${s.name}.sql`]);
    wrangler(['r2', 'object', 'put', `${BUCKET}/${START_FRAME_KEY}`, ...common, '--file', frame, '--content-type', 'image/jpeg']);
  }
  console.log('e2e: test key, secrets, seven local rooms and the start frame ready');
}
