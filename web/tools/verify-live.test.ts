import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// verify-live.sh against a stub curl (and sleep) placed first on PATH. Nothing here touches the network.
const repo = fileURLToPath(new URL('..', import.meta.url));
const bin = mkdtempSync(join(tmpdir(), 'owd-stub-'));
afterAll(() => rmSync(bin, { recursive: true, force: true }));

const CURL = `#!/usr/bin/env bash
echo "curl $*" >> "$STUB_LOG"
cfg=""
for a in "$@"; do if [ "$a" = "--config" ] || [ "$a" = "-K" ]; then cfg="$(cat)"; fi; done
if [ -n "\${STUB_DOWN:-}" ]; then case " $* " in *'%{http_code}'*) printf '000 ' ;; esac; exit 7; fi
if [[ "$cfg" == *workers/subdomain* ]]; then
  [ -n "\${STUB_API_RC:-}" ] && exit "$STUB_API_RC"
  printf '%s' "\${STUB_API-}"; exit 0
fi
url="\${@: -1}"
case " $* " in *CF_Authorization=forged*) printf '%s %s' "\${STUB_COOKIE_CODE:-\${STUB_FORGED_CODE:-\${STUB_CODE:-302}}}" "\${STUB_COOKIE_LOC-\${STUB_FORGED_LOC-\${STUB_LOC-}}}"; exit 0 ;; esac
case " $* " in *forged.token.value*) printf '%s %s' "\${STUB_FORGED_CODE:-\${STUB_CODE:-302}}" "\${STUB_FORGED_LOC-\${STUB_LOC-}}"; exit 0 ;; esac
if [ -n "\${STUB_ODD_URL:-}" ] && [ "$url" = "$STUB_ODD_URL" ]; then printf '%s %s' "$STUB_ODD_CODE" "\${STUB_ODD_LOC-}"; exit 0; fi
if [ -n "\${STUB_TARGET_URL:-}" ] && [ "$url" = "$STUB_TARGET_URL" ]; then printf '%s %s' "$STUB_TARGET_CODE" "\${STUB_TARGET_LOC-}"; exit 0; fi
case " $* " in *'%{http_code}'*) mode=code ;; *' -I '*) mode=head ;; *) mode=other ;; esac
if [ "$mode" = head ]; then printf '%s\\n' "\${STUB_HEAD:-HTTP/2 200}"; exit 0; fi
if [[ "$url" == *.workers.dev/* ]]; then printf '%s ' "\${STUB_WD_CODE:-404}"; exit 0; fi
if [ "$mode" = other ] && [ "$url" = "https://onewishdubplate.studionephele.com/" ]; then
  [ -n "\${STUB_BODY_RC:-}" ] && exit "$STUB_BODY_RC"
  printf '%s' "\${STUB_BODY-<!doctype html><html><head><title>x</title></head><body><p>noindex</p></body></html>}"; exit 0
fi
if [ "$url" = "https://onewishdubplate.studionephele.com/" ]; then printf '%s ' "\${STUB_HOME_CODE:-200}"; exit 0; fi
printf '%s %s' "\${STUB_CODE:-302}" "\${STUB_LOC-}"
`;
writeFileSync(join(bin, 'curl'), CURL);
writeFileSync(join(bin, 'sleep'), '#!/usr/bin/env bash\necho "sleep $*" >> "$STUB_LOG"\n');
chmodSync(join(bin, 'curl'), 0o755);
chmodSync(join(bin, 'sleep'), 0o755);

const GOOD_API = JSON.stringify({ success: true, result: { subdomain: 'mysub' } });
const access = (host: string, team = 'fixture') => `https://${team}.cloudflareaccess.com/cdn-cgi/access/login/${host}?kid=abc&redirect_url=%2F`;
const TOKEN = 'tok-FAKE-123';
const ACCOUNT = 'acct-FAKE-456';

function run(stage: 'staging' | 'production', stub: Record<string, string> = {}, env: Record<string, string> = {}) {
  const log = join(bin, `log-${Math.random().toString(36).slice(2)}`);
  writeFileSync(log, '');
  const base = { ...process.env } as Record<string, string>;
  delete base.OWD_TEAM_DOMAIN;
  const r = spawnSync('bash', ['tools/verify-live.sh', stage], {
    cwd: repo, encoding: 'utf8',
    env: {
      ...base, PATH: `${bin}:${process.env.PATH}`, STUB_LOG: log, CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT,
      STUB_API: GOOD_API, STUB_LOC: access(stage === 'staging' ? 'staging-onewishdubplate.studionephele.com' : 'onewishdubplate.studionephele.com'), ...stub, ...env,
    },
  });
  return { status: r.status, out: r.stdout + r.stderr, log: readFileSync(log, 'utf8') };
}

describe('verify-live.sh (stub curl)', () => {
  it('passes a staging stage whose every path goes to Access and whose workers.dev hosts are 404', () => {
    const r = run('staging');
    expect(r.status).toBe(0);
    expect(r.out).not.toMatch(/BAD/);
    expect(r.out).toContain('onewishdubplate-staging.<subdomain>.workers.dev -> 404');
  });
  it('prints no identifier and keeps the token out of curl argv', () => {
    const r = run('staging');
    for (const v of [TOKEN, ACCOUNT, 'mysub']) expect(r.out).not.toContain(v);
    expect(r.log).not.toContain(TOKEN);
    expect(r.log).toContain('--config -');
  });
  it('checks production as staging while the whole host is gated (OWD_WHOLE_HOST=1, before Gate G)', () => {
    const host = 'onewishdubplate.studionephele.com';
    const r = run('production', { STUB_HOME_CODE: `302 ${access(host)}` }, { OWD_WHOLE_HOST: '1' });
    expect(r.status).toBe(0);
    for (const p of STAGING_PATHS) expect(r.out).toContain(`OK   ${host}${p} signed out -> Access (302)`);
    expect(r.out).not.toMatch(/indexable|BAD/);
    // a public home page while the host should be gated is a failure
    const open = run('production', {}, { OWD_WHOLE_HOST: '1' });
    expect(open.status).toBe(1);
    expect(open.out).toContain(`BAD  ${host}/`);
  });
  it('refuses an OWD_WHOLE_HOST other than 1', () => {
    const r = run('production', {}, { OWD_WHOLE_HOST: 'yes' });
    expect(r.status).toBe(2);
    expect(r.out).toContain('OWD_WHOLE_HOST must be 1 or unset');
  });
  it('accepts a 303 as well as a 302', () => {
    expect(run('staging', { STUB_CODE: '303' }).status).toBe(0);
  });
  it('fails a redirect to another site that merely carries the Access path, and names only its host', () => {
    const evil = 'https://evil.example/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com?kid=SECRETQUERY';
    const r = run('staging', { STUB_LOC: evil });
    expect(r.status).toBe(1);
    expect(r.out).toContain('BAD  staging-onewishdubplate.studionephele.com/ signed out -> 302 evil.example');
    expect(r.out).not.toContain('SECRETQUERY');
    expect(r.out).not.toContain('/cdn-cgi');
  });
  it.each([
    'https://fixture.cloudflareaccess.com.evil.example/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com',
    'https://fixture.cloudflareaccess.com@evil.example/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com',
    'https://evil.example/fixture.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com',
    'https://fixture.cloudflareaccess.com/cdn-cgi/access/login/onewishdubplate.studionephele.com',
    'https://fixture.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com.evil.example',
    'http://fixture.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com',
    'https://evil.com?.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com/',
    'https://evil.com#.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com/',
    'https://evil.com:443.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com/',
    'https://a.b.cloudflareaccess.com/cdn-cgi/access/login/staging-onewishdubplate.studionephele.com',
  ])('fails the lookalike redirect %s', (loc) => {
    expect(run('staging', { STUB_LOC: loc }).status).toBe(1);
  });
  it('fails a 200 or a missing redirect', () => {
    expect(run('staging', { STUB_CODE: '200', STUB_LOC: '' }).out).toContain('BAD  staging-onewishdubplate.studionephele.com/ signed out -> 200 (no redirect)');
    expect(run('staging', { STUB_CODE: '200', STUB_LOC: '' }).status).toBe(1);
  });
  it('holds the redirect to the configured team when OWD_TEAM_DOMAIN is set (bare name or full host)', () => {
    const loc = access('staging-onewishdubplate.studionephele.com', 'someoneelse');
    expect(run('staging', { STUB_LOC: loc }, { OWD_TEAM_DOMAIN: 'fixture.cloudflareaccess.com' }).status).toBe(1);
    expect(run('staging', {}, { OWD_TEAM_DOMAIN: 'fixture.cloudflareaccess.com' }).status).toBe(0);
    expect(run('staging', {}, { OWD_TEAM_DOMAIN: 'fixture' }).status).toBe(0);
    expect(run('staging', { STUB_LOC: loc }, { OWD_TEAM_DOMAIN: 'fixture' }).status).toBe(1);
  });
  it('reads an uppercase or URL-shaped OWD_TEAM_DOMAIN the way gen-wrangler does', () => {
    for (const team of ['FIXTURE', 'fixture.cloudflareaccess.com', 'https://fixture.cloudflareaccess.com/x', 'HTTPS://FIXTURE']) {
      const r = run('staging', {}, { OWD_TEAM_DOMAIN: team });
      expect(r.status, `${team}\n${r.out}`).toBe(0);
    }
    expect(run('staging', { STUB_LOC: access('staging-onewishdubplate.studionephele.com', 'someoneelse') }, { OWD_TEAM_DOMAIN: 'FIXTURE' }).status).toBe(1);
  });
  it('reports an unreachable host as inconclusive after two retries with a 2 s pause, and still fails', () => {
    const r = run('staging', { STUB_DOWN: '1' });
    expect(r.status).toBe(1);
    expect(r.out).toContain('BAD  staging-onewishdubplate.studionephele.com/nope signed out UNREACHABLE (inconclusive)');
    const tries = r.log.split('\n').filter((l) => l.endsWith('https://staging-onewishdubplate.studionephele.com/nope'));
    expect(tries).toHaveLength(3);
    expect(r.log.split('\n').filter((l) => l === 'sleep 2')).toHaveLength(22);
  });
  it.each([
    ['curl exits non-zero (HTTP error, timeout)', { STUB_API_RC: '22' }],
    ['the API says success:false', { STUB_API: '{"success":false,"result":null}' }],
    ['the body is not JSON', { STUB_API: '<html>502</html>' }],
    ['the body is empty', { STUB_API: '' }],
    ['success is missing', { STUB_API: '{"result":{"subdomain":""}}' }],
    ['the subdomain is not a plain label', { STUB_API: '{"success":true,"result":{"subdomain":"a/../b"}}' }],
  ])('fails closed when %s', (_name, stub) => {
    const r = run('staging', stub);
    expect(r.status).toBe(1);
    expect(r.out).toContain("BAD  could not read the account's workers.dev subdomain");
  });
  it('passes with no workers.dev subdomain on the account, and fails a workers.dev host that answers', () => {
    const none = run('staging', { STUB_API: '{"success":true,"result":{"subdomain":null}}' });
    expect(none.status).toBe(0);
    expect(none.out).toContain('no workers.dev subdomain');
    const up = run('staging', { STUB_WD_CODE: '200' });
    expect(up.status).toBe(1);
    expect(up.out).toContain('BAD  onewishdubplate.<subdomain>.workers.dev -> 200');
  });
  it('uses connect and total timeouts on every curl', () => {
    const lines = run('staging').log.split('\n').filter((l) => l.startsWith('curl '));
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) expect(l).toContain('--connect-timeout 5 --max-time 20');
    expect(lines.find((l) => l.includes('--config'))).toContain('--fail');
  });
  const STAGING_PATHS = ['/', '/room', '/room/', '/api/whoami', '//api/whoami', '/ROOM', '/%72oom/', '/work/stilldrawn', '/nope'];
  const PRODUCTION_PATHS = ['/room', '/room/', '/api/whoami', '//api/whoami', '//room', '/ROOM', '/%72oom/'];
  const FORGED = 'Cf-Access-Jwt-Assertion: forged.token.value';
  const COOKIE = 'Cookie: CF_Authorization=forged.token.value';
  it.each([['staging', STAGING_PATHS], ['production', PRODUCTION_PATHS]] as const)('%s: every room path, odd spellings included, goes to Access, then the forged-token and forged-cookie requests do too', (stage, paths) => {
    const host = stage === 'staging' ? 'staging-onewishdubplate.studionephele.com' : 'onewishdubplate.studionephele.com';
    const r = run(stage);
    expect(r.status).toBe(0);
    for (const p of paths) expect(r.out).toContain(`OK   ${host}${p} signed out -> Access (302)`);
    expect(r.out).toContain(`OK   ${host}/room with a forged token -> Access (302)`);
    expect(r.out).toContain(`OK   ${host}/room with a forged cookie -> Access (302)`);
    expect(r.out).not.toMatch(/BAD/);
    // the header goes before the URL, which stays curl's last argument, and only the forged requests carry it
    const forged = r.log.split('\n').filter((l) => l.includes('forged.token.value'));
    expect(forged).toHaveLength(2);
    expect(forged.some((l) => l.endsWith(`-H ${FORGED} https://${host}/room`))).toBe(true);
    expect(forged.some((l) => l.endsWith(`-H ${COOKIE} https://${host}/room`))).toBe(true);
  });
  it.each([
    ['staging', 'STUB_FORGED', 'with a forged token'], ['production', 'STUB_FORGED', 'with a forged token'],
    ['staging', 'STUB_COOKIE', 'with a forged cookie'], ['production', 'STUB_COOKIE', 'with a forged cookie'],
  ] as const)('%s: a %s request that Access does not take fails the run', (stage, key, what) => {
    const host = stage === 'staging' ? 'staging-onewishdubplate.studionephele.com' : 'onewishdubplate.studionephele.com';
    for (const [code, loc, shown] of [
      ['200', '', '200 (no redirect)'],
      ['401', '', '401 (no redirect)'],
      ['302', 'https://evil.example/cdn-cgi/access/login/' + host, '302 evil.example'],
      ['302', 'https://' + host + '/room', `302 ${host}`],
    ]) {
      const r = run(stage, { [`${key}_CODE`]: code, [`${key}_LOC`]: loc });
      expect(r.status).toBe(1);
      expect(r.out).toContain(`BAD  ${host}/room ${what} -> ${shown}`);
      // the plain signed-out probe of the same path still passes: only the forged one is wrong
      expect(r.out).toContain(`OK   ${host}/room signed out -> Access (302)`);
    }
    expect(run(stage, { [`${key}_LOC`]: access(host) }).status).toBe(0);
  });
  it('a forged request that cannot be answered is inconclusive, never a pass, and says which request', () => {
    const t = run('staging', { STUB_FORGED_CODE: '000' });
    expect(t.status).toBe(1);
    expect(t.out).toContain('BAD  staging-onewishdubplate.studionephele.com/room with a forged token UNREACHABLE (inconclusive)');
    const c = run('staging', { STUB_COOKIE_CODE: '000' });
    expect(c.status).toBe(1);
    expect(c.out).toContain('BAD  staging-onewishdubplate.studionephele.com/room with a forged cookie UNREACHABLE (inconclusive)');
    expect(c.out).toContain('OK   staging-onewishdubplate.studionephele.com/room with a forged token -> Access (302)');
  });
  // An odd spelling may be canonicalised (by the asset layer or the Worker) to its one expected target: a 307/308 to
  // exactly the same host's target is followed, and the target must then reach Access. Anything else is BAD.
  const H = { staging: 'staging-onewishdubplate.studionephele.com', production: 'onewishdubplate.studionephele.com' } as const;
  it.each([
    ['staging', '//api/whoami', '308', '/api/whoami'],
    ['staging', '/%72oom/', '307', '/room/'],
    ['production', '//room', '307', '/room'],
    ['production', '/%72oom/', '308', '/room/'],
  ] as const)('%s: %s answered %s to exactly the same host\'s %s, which then reaches Access, is OK', (stage, path, code, to) => {
    const r = run(stage, { STUB_ODD_URL: `https://${H[stage]}${path}`, STUB_ODD_CODE: code, STUB_ODD_LOC: `https://${H[stage]}${to}` });
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain(`OK   ${H[stage]}${path} signed out -> canonical ${to} (${code}) -> Access (302)`);
    expect(r.out).not.toMatch(/BAD/);
    // the target was probed as a follow-up of the odd spelling, not only in its own right
    const probes = r.log.split('\n').filter((l) => l.endsWith(`https://${H[stage]}${to}`));
    expect(probes.length).toBeGreaterThanOrEqual(stage === 'staging' && to === '/api/whoami' ? 2 : 1);
  });
  it.each([
    ['a target that answers 200', '200', '', '200 (no redirect)'],
    ['a target that redirects elsewhere', '302', 'https://evil.example/cdn-cgi/access/login/H', '302 evil.example'],
    ['a target that canonicalises again', '308', 'https://H/api/whoami/', '308 H'],
  ])('staging: the right target but %s is BAD', (_, code, loc, shown) => {
    const host = H.staging;
    const r = run('staging', {
      STUB_ODD_URL: `https://${host}//api/whoami`, STUB_ODD_CODE: '308', STUB_ODD_LOC: `https://${host}/api/whoami`,
      STUB_TARGET_URL: `https://${host}/api/whoami`, STUB_TARGET_CODE: code, STUB_TARGET_LOC: loc.replace('H', host),
    });
    expect(r.status).toBe(1);
    expect(r.out).toContain(`BAD  ${host}//api/whoami signed out -> canonical /api/whoami (308) -> ${shown.replace('H', host)}`);
  });
  it('staging: the right target that cannot be reached is inconclusive, never a pass', () => {
    const host = H.staging;
    const r = run('staging', {
      STUB_ODD_URL: `https://${host}/%72oom/`, STUB_ODD_CODE: '307', STUB_ODD_LOC: `https://${host}/room/`,
      STUB_TARGET_URL: `https://${host}/room/`, STUB_TARGET_CODE: '000',
    });
    expect(r.status).toBe(1);
    expect(r.out).toContain(`BAD  ${host}/%72oom/ signed out -> canonical /room/ (307) UNREACHABLE (inconclusive)`);
  });
  it.each([
    ['/room itself', '/room', '307', 'https://H/room/', '307 H'],
    ['/room/ itself', '/room/', '308', 'https://H/room', '308 H'],
    ['another host', '//api/whoami', '307', 'https://evil.example/api/whoami', '307 evil.example'],
    ['a lookalike host', '//api/whoami', '307', 'https://H.evil.example/api/whoami', '307 H.evil.example'],
    ['userinfo in front of another host', '//api/whoami', '307', 'https://H@evil.example/api/whoami', '307 evil.example'],
    ['plain http', '//api/whoami', '308', 'http://H/api/whoami', '308 H'],
    ['a 301', '//api/whoami', '301', 'https://H/api/whoami', '301 H'],
    ['a 302 to the room, not Access', '//api/whoami', '302', 'https://H/api/whoami', '302 H'],
    ['a path outside the room', '//api/whoami', '307', 'https://H/work', '307 H'],
    ['a path that only starts with the letters', '/%72oom/', '307', 'https://H/roomx', '307 H'],
    ['no redirect', '/%72oom/', '307', '', '307 (no redirect)'],
    ['another room page than the spelling names', '//api/whoami', '307', 'https://H/room', '307 H'],
    ['/room without its slash for /%72oom/', '/%72oom/', '308', 'https://H/room', '308 H'],
    ['a dot segment', '//api/whoami', '308', 'https://H/room/./cv', '308 H'],
    ['a parent segment', '//api/whoami', '308', 'https://H/x/../api/whoami', '308 H'],
    ['an encoded slash', '//api/whoami', '308', 'https://H/room%2Fcv', '308 H'],
    ['an encoded dot segment', '//api/whoami', '308', 'https://H/room/%2e/cv', '308 H'],
    ['the odd spelling again', '//api/whoami', '308', 'https://H//api/whoami', '308 H'],
    ['a query', '/%72oom/', '308', 'https://H/room/?a=b', '308 H'],
    ['a fragment', '/%72oom/', '308', 'https://H/room/#c', '308 H'],
    ['an upper-case host', '//api/whoami', '308', 'https://STAGING-ONEWISHDUBPLATE.studionephele.com/api/whoami', '308 STAGING-ONEWISHDUBPLATE.studionephele.com'],
  ])('staging: %s stays BAD', (_, path, code, to, shown) => {
    const host = H.staging;
    const r = run('staging', { STUB_ODD_URL: `https://${host}${path}`, STUB_ODD_CODE: code, STUB_ODD_LOC: to.replace('H', host) });
    expect(r.status).toBe(1);
    expect(r.out).toContain(`BAD  ${host}${path} signed out -> ${shown.replace('H', host)}`);
  });
  it('a canonical redirect is not accepted for a forged request to /room', () => {
    const r = run('production', { STUB_FORGED_CODE: '307', STUB_FORGED_LOC: 'https://onewishdubplate.studionephele.com/room/' });
    expect(r.status).toBe(1);
    expect(r.out).toContain('BAD  onewishdubplate.studionephele.com/room with a forged token -> 307 onewishdubplate.studionephele.com');
  });
  it('production: home is 200 and indexable, room paths go to Access', () => {
    expect(run('production').status).toBe(0);
    const noindex = run('production', { STUB_HEAD: 'x-robots-tag: noindex' });
    expect(noindex.status).toBe(1);
    expect(noindex.out).toContain('BAD  onewishdubplate.studionephele.com/ 200 x-robots-tag: noindex');
    expect(run('production', { STUB_HOME_CODE: '500' }).status).toBe(1);
  });
  describe('production: the home page\'s HTML must not say noindex (the clearance check, 4 Nov)', () => {
    const host = 'onewishdubplate.studionephele.com';
    const BAD = `BAD  ${host}/ has a robots meta tag saying noindex`;
    const page = (meta: string) => `<!doctype html><html><head><title>x</title>${meta}</head><body><p>noindex</p></body></html>`;
    it('passes a page with no robots meta, and says so; the word noindex elsewhere in the page is not a tag', () => {
      const r = run('production');
      expect(r.status).toBe(0);
      expect(r.out).toContain(`OK   ${host}/ has no noindex robots meta tag`);
      // the body is fetched as a plain GET of the home page, after the header check, with the same timeouts
      const gets = r.log.split('\n').filter((l) => l === `curl -s --connect-timeout 5 --max-time 20 https://${host}/`);
      expect(gets).toHaveLength(1);
    });
    it.each([
      ['the page\'s own tag', '<meta name="robots" content="noindex">'],
      ['with other directives', '<meta name="robots" content="noindex, nofollow">'],
      ['in capitals and single quotes', "<META NAME='Robots' CONTENT='NOINDEX'>"],
      ['unquoted', '<meta name=robots content=noindex>'],
      ['content first, self-closed', '<meta content="noindex" name="robots" />'],
      ['over several lines', '<meta\n  name="robots"\n  content="noindex"\n/>'],
      ['after a harmless meta', '<meta name="description" content="x"><meta name="robots" content="noindex">'],
    ])('fails %s', (_name, meta) => {
      const r = run('production', { STUB_BODY: page(meta) });
      expect(r.status).toBe(1);
      expect(r.out).toContain(BAD);
      expect(r.out).not.toContain(`OK   ${host}/ has no noindex`);
    });
    it.each([
      ['an indexable robots tag', '<meta name="robots" content="index, follow">'],
      ['another meta that mentions noindex', '<meta name="description" content="never noindex">'],
      ['a robots tag in a different meta from a noindex one', '<meta name="robots" content="all"><meta name="x" content="noindex">'],
    ])('passes %s', (_name, meta) => {
      const r = run('production', { STUB_BODY: page(meta) });
      expect(r.status, r.out).toBe(0);
      expect(r.out).not.toContain(BAD);
    });
    it('still fails the X-Robots-Tag header on its own', () => {
      const r = run('production', { STUB_HEAD: 'x-robots-tag: noindex', STUB_BODY: page('') });
      expect(r.status).toBe(1);
      expect(r.out).toContain(`BAD  ${host}/ 200 x-robots-tag: noindex`);
      expect(r.out).toContain(`OK   ${host}/ has no noindex robots meta tag`);
    });
    it('fails closed when the body is empty or cannot be read', () => {
      const empty = run('production', { STUB_BODY: '' });
      expect(empty.status).toBe(1);
      expect(empty.out).toContain(`BAD  ${host}/ could not read the page body`);
      const down = run('production', { STUB_BODY_RC: '7' });
      expect(down.status).toBe(1);
      expect(down.out).toContain(`BAD  ${host}/ could not read the page body`);
    });
    it('does not look at the body when the home page is not a 200, or when the host is still gated', () => {
      expect(run('production', { STUB_HOME_CODE: '500' }).out).not.toMatch(/robots meta|page body/);
      const gated = run('production', { STUB_HOME_CODE: `302 ${access(host)}` }, { OWD_WHOLE_HOST: '1' });
      expect(gated.out).not.toMatch(/robots meta|page body/);
      expect(run('staging').out).not.toMatch(/robots meta|page body/);
    });
  });
});
