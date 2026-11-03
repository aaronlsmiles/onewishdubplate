import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeMasker } from './mask-ids.ts';

const maskIds = (text: string, e: Record<string, string | undefined>) => makeMasker(e)(text);

const env = {
  CLOUDFLARE_ACCOUNT_ID: 'acct0123456789abcdef',
  OWD_D1_ID: 'd1prod-aaaa-bbbb',
  OWD_D1_ID_STAGING: 'd1stag-cccc-dddd',
  OWD_POLICY_AUD: 'aud+prod/with.regex(chars)',
  OWD_POLICY_AUD_STAGING: 'audstaging',
  OWD_TEAM_DOMAIN: 'team.cloudflareaccess.com',
  CLOUDFLARE_API_TOKEN: 'tok_secret_value',
};

describe('maskIds', () => {
  it('masks every identifier and the API token, wherever it appears, including regex characters', () => {
    const text = Object.values(env).map((v) => `x ${v} y`).join('\n') + `\n${env.OWD_D1_ID} twice ${env.OWD_D1_ID}`;
    const out = maskIds(text, env);
    for (const v of Object.values(env)) expect(out).not.toContain(v);
    expect(out.match(/<redacted>/g)).toHaveLength(Object.keys(env).length + 2);
  });
  it('masks the longer value first when one contains another', () => {
    expect(maskIds('a team.cloudflareaccess.com.extra b team.cloudflareaccess.com c', { OWD_TEAM_DOMAIN: 'team', CLOUDFLARE_ACCOUNT_ID: 'team.cloudflareaccess.com.extra' }))
      .toBe('a <redacted> b <redacted> c');
  });
  it.each(['Fixture', 'https://FIXTURE/', ' fixture.CloudflareAccess.com '])('masks the team host as gen-wrangler writes it (OWD_TEAM_DOMAIN=%j)', (team) => {
    const out = maskIds('vars: TEAM_DOMAIN=fixture.cloudflareaccess.com', { OWD_TEAM_DOMAIN: team });
    expect(out).toBe('vars: TEAM_DOMAIN=<redacted>');
  });
  it('masks values given upper case or padded in the environment, and found in any case in the text', () => {
    const e = { OWD_D1_ID: '  11111111-2222-4333-8444-555555555555\n', OWD_POLICY_AUD: ` ${'B'.repeat(64)} `, CLOUDFLARE_ACCOUNT_ID: 'ABCDEF0123456789' };
    const text = `db 11111111-2222-4333-8444-555555555555 aud ${'b'.repeat(64)} acct abcdef0123456789 ACCT ABCDEF0123456789 DB 11111111-2222-4333-8444-555555555555`;
    expect(maskIds(text, e)).toBe('db <redacted> aud <redacted> acct <redacted> ACCT <redacted> DB <redacted>');
  });
  // wrangler shows a plain-text var of 40+ characters as its first 37 and "..." (security review 2, C.9).
  it("masks wrangler's truncated form of a long value", () => {
    const aud = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const line = `env.POLICY_AUD ("${aud.slice(0, 37)}...")      Environment Variable`;
    expect(maskIds(line, { OWD_POLICY_AUD: aud })).toBe('env.POLICY_AUD ("<redacted>...")      Environment Variable');
    const team = 'a-rather-long-team-name-for-testing.cloudflareaccess.com';
    expect(maskIds(`env.TEAM_DOMAIN ("${team.slice(0, 37)}...")`, { OWD_TEAM_DOMAIN: team })).toBe('env.TEAM_DOMAIN ("<redacted>...")');
  });
  it('masks any run of 32 or more hex characters, in any case, even with nothing in the environment', () => {
    const line = 'env.POLICY_AUD ("0123456789abcdef0123456789abcdef01234...")';
    expect(maskIds(line, {})).toBe('env.POLICY_AUD ("<redacted>...")');
    expect(maskIds(`account ${'A1'.repeat(16)} and ${'f'.repeat(64)}.`, {})).toBe('account <redacted> and <redacted>.');
    expect(maskIds(`short ${'a'.repeat(31)} stays`, {})).toBe(`short ${'a'.repeat(31)} stays`);
  });
  it("leaves a dashed UUID that is not an identifier readable (wrangler's Version ID)", () => {
    const line = 'Current Version ID: 11111111-2222-4333-8444-555555555555';
    expect(maskIds(line, { OWD_D1_ID: '66666666-7777-4888-8999-aaaaaaaaaaaa' })).toBe(line);
  });
  it('ignores unset and empty values and leaves other text alone', () => {
    expect(maskIds('nothing to hide here', { OWD_D1_ID: '', OWD_POLICY_AUD: undefined })).toBe('nothing to hide here');
    expect(maskIds('keep', {})).toBe('keep');
  });
});

// The matcher is built once and reused for every line (round-3 review).
describe('makeMasker', () => {
  it('builds one masker that masks line after line', () => {
    const mask = makeMasker(env);
    const lines = [`a ${env.OWD_D1_ID} b`, `c ${env.OWD_D1_ID.toUpperCase()} d`, 'plain', `${'f'.repeat(40)}`, `e ${env.OWD_D1_ID} f`];
    expect(lines.map(mask)).toEqual(['a <redacted> b', 'c <redacted> d', 'plain', '<redacted>', 'e <redacted> f']);
  });
  it('the filter builds its masker before reading stdin', () => {
    const src = readFileSync(fileURLToPath(new URL('./mask-ids.ts', import.meta.url)), 'utf8');
    const main = src.slice(src.indexOf('if (isMain('));
    expect(main.indexOf('makeMasker(process.env)')).toBeGreaterThan(-1);
    expect(main.indexOf('makeMasker(process.env)')).toBeLessThan(main.indexOf('for await'));
    expect(main.slice(main.indexOf('for await'))).not.toMatch(/makeMasker\(/);
  });
});

describe('mask-ids.ts as a filter', () => {
  const script = fileURLToPath(new URL('./mask-ids.ts', import.meta.url));
  it('masks stdin to stdout and exits 0', () => {
    const r = spawnSync(process.execPath, [script], { input: `vars: TEAM_DOMAIN=${env.OWD_TEAM_DOMAIN}\nPOLICY_AUD=${env.OWD_POLICY_AUD}\n`, env, encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('vars: TEAM_DOMAIN=<redacted>\nPOLICY_AUD=<redacted>\n');
  });
});
