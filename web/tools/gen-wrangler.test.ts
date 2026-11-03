import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { capsFromEnv, idsFromEnv, normTeamDomain, openFromEnv, renderConfig, ROOM_PATHS } from './gen-wrangler.ts';

const PLACEHOLDERS = {
  production: { d1Id: '<D1_DATABASE_ID>', teamDomain: '<TEAM_DOMAIN>', policyAud: '<POLICY_AUD>' },
  staging: { d1Id: '<D1_DATABASE_ID_STAGING>', teamDomain: '<TEAM_DOMAIN>', policyAud: '<POLICY_AUD_STAGING>' },
};

describe('renderConfig', () => {
  it('matches the committed template when given its placeholders', () => {
    const text = readFileSync(new URL('../wrangler.example.jsonc', import.meta.url), 'utf8');
    const example = JSON.parse(text.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'));
    expect(renderConfig(PLACEHOLDERS)).toEqual(example);
  });
  it('turns workers.dev and preview URLs off in every environment', () => {
    const c = renderConfig({ production: {}, staging: {} });
    for (const e of [c, c.env.staging]) expect([e.workers_dev, e.preview_urls]).toEqual([false, false]);
  });
  it('sends the room page and the api to the Worker first in every environment', () => {
    const c = renderConfig({ production: {}, staging: {} });
    expect(ROOM_PATHS).toEqual(['/room', '/room/*', '/api/*']);
    for (const e of [c, c.env.staging]) expect(e.assets.run_worker_first).toEqual(ROOM_PATHS);
  });
  it('routes each stage to its own host only', () => {
    const c = renderConfig({ production: {}, staging: {} });
    expect(c.routes).toEqual([{ pattern: 'onewishdubplate.studionephele.com', custom_domain: true }]);
    expect(c.env.staging.routes).toEqual([{ pattern: 'staging-onewishdubplate.studionephele.com', custom_domain: true }]);
    expect([c.name, c.env.staging.name]).toEqual(['onewishdubplate', 'onewishdubplate-staging']);
  });
  it('leaves D1 and the Access vars out until their ids exist', () => {
    const c = renderConfig({ production: {}, staging: {} });
    for (const e of [c, c.env.staging]) {
      expect(e).not.toHaveProperty('d1_databases');
      expect(e).not.toHaveProperty('vars');
    }
  });
  it('turns source maps off at the top level, so the adapter does not write true; staging inherits it', () => {
    const c = renderConfig({ production: {}, staging: {} });
    expect(c.upload_source_maps).toBe(false);
    // A key set inside env.staging would override the inherited one; none is needed.
    expect(c.env.staging).not.toHaveProperty('upload_source_maps');
  });
  it('never writes an account id', () => {
    expect(JSON.stringify(renderConfig(PLACEHOLDERS))).not.toMatch(/account_id/);
  });
});

describe('the team domain', () => {
  it.each([
    ['fixture', 'fixture.cloudflareaccess.com'],
    ['Fixture', 'fixture.cloudflareaccess.com'],
    ['fixture.cloudflareaccess.com', 'fixture.cloudflareaccess.com'],
    ['https://Fixture.CloudflareAccess.com/', 'fixture.cloudflareaccess.com'],
    ['  https://fixture/cdn-cgi/x ', 'fixture.cloudflareaccess.com'],
  ])('normalises %j to %s', (input, want) => {
    expect(normTeamDomain(input)).toBe(want);
  });
  it.each([undefined, '', '   ', 'https://'])('has nothing to normalise in %j', (v) => {
    expect(normTeamDomain(v)).toBeUndefined();
  });
  it('idsFromEnv trims and lowercases both audiences, as the Worker and check-stage read them', () => {
    const ids = idsFromEnv({ OWD_POLICY_AUD: ` ${'B'.repeat(64)}\n`, OWD_POLICY_AUD_STAGING: '\t' + 'C'.repeat(64) });
    expect([ids.production.policyAud, ids.staging.policyAud]).toEqual(['b'.repeat(64), 'c'.repeat(64)]);
  });
  it('idsFromEnv trims both D1 ids, and a blank one is none (no d1_databases block)', () => {
    const prod = '11111111-2222-4333-8444-555555555555';
    const stag = '66666666-7777-4888-8999-aaaaaaaaaaaa';
    const ids = idsFromEnv({ OWD_D1_ID: ` ${prod}\n`, OWD_D1_ID_STAGING: `\t${stag} ` });
    expect([ids.production.d1Id, ids.staging.d1Id]).toEqual([prod, stag]);
    const blank = idsFromEnv({ OWD_D1_ID: '  ', OWD_D1_ID_STAGING: stag });
    expect(blank.production.d1Id).toBeUndefined();
    const cfg = renderConfig(blank) as Record<string, unknown> & { env: { staging: { d1_databases: { database_id: string }[] } } };
    expect('d1_databases' in cfg).toBe(false);
    expect(cfg.env.staging.d1_databases[0].database_id).toBe(stag);
  });
  it('idsFromEnv treats a blank audience as none, so no vars block is written for that stage', () => {
    const ids = idsFromEnv({ OWD_TEAM_DOMAIN: 'fixture', OWD_POLICY_AUD: '  ', OWD_POLICY_AUD_STAGING: 'c'.repeat(64) });
    expect(ids.production.policyAud).toBeUndefined();
    const cfg = renderConfig(ids) as Record<string, unknown> & { env: { staging: Record<string, unknown> } };
    expect('vars' in cfg).toBe(false);
    expect(cfg.env.staging.vars).toMatchObject({ TEAM_DOMAIN: 'fixture.cloudflareaccess.com', POLICY_AUD: 'c'.repeat(64) });
  });
  it('is applied to both stages by idsFromEnv', () => {
    const ids = idsFromEnv({ OWD_TEAM_DOMAIN: 'https://Fixture' });
    expect([ids.production.teamDomain, ids.staging.teamDomain]).toEqual(['fixture.cloudflareaccess.com', 'fixture.cloudflareaccess.com']);
  });
});

describe('the caps', () => {
  const ids = { teamDomain: 'fixture.cloudflareaccess.com', policyAud: 'a'.repeat(64) };
  it('writes the defaults as vars beside the Access vars', () => {
    const c = renderConfig({ production: ids, staging: ids });
    expect(c.vars).toMatchObject({ OWD_CAP_READINGS_VISITOR: '2', OWD_CAP_READINGS_ALL: '10', OWD_CAP_CREDITS_DAY: '500', OWD_CAP_CREDITS_MONTH: '2000', OWD_CAP_CALLS_DAY: '20' });
  });
  it('writes each stage its own clip prefix, and nothing in the environment changes it', () => {
    const c = renderConfig(idsFromEnv({ OWD_TEAM_DOMAIN: 'fixture', OWD_POLICY_AUD: 'a'.repeat(64), OWD_POLICY_AUD_STAGING: 'b'.repeat(64), OWD_ROOM_PREFIX: 'x/', OWD_ROOM_PREFIX_STAGING: 'y/' }));
    expect(c.vars).toMatchObject({ OWD_ROOM_PREFIX: 'onewishdubplate/room/' });
    expect(c.env.staging.vars).toMatchObject({ OWD_ROOM_PREFIX: 'onewishdubplate/room-staging/' });
  });
  it('writes the arbiter-call cap per stage, with a _STAGING override', () => {
    const e = idsFromEnv({ OWD_TEAM_DOMAIN: 'fixture', OWD_POLICY_AUD: 'a'.repeat(64), OWD_POLICY_AUD_STAGING: 'b'.repeat(64), OWD_CAP_CALLS_DAY_STAGING: '2' });
    const c = renderConfig(e);
    expect(c.env.staging.vars).toMatchObject({ OWD_CAP_CALLS_DAY: '2' });
    expect(c.vars).toMatchObject({ OWD_CAP_CALLS_DAY: '20' });
    expect(() => capsFromEnv({ OWD_CAP_CALLS_DAY: 'many' }, '')).toThrow(/OWD_CAP_CALLS_DAY must be a whole number$/);
  });
  it('lets staging set its own and leaves production alone', () => {
    const e = idsFromEnv({ OWD_TEAM_DOMAIN: 'fixture', OWD_POLICY_AUD: 'a'.repeat(64), OWD_POLICY_AUD_STAGING: 'b'.repeat(64), OWD_CAP_READINGS_VISITOR_STAGING: ' 1 ', OWD_CAP_CREDITS_DAY_STAGING: '60' });
    const c = renderConfig(e);
    expect(c.env.staging.vars).toMatchObject({ OWD_CAP_READINGS_VISITOR: '1', OWD_CAP_READINGS_ALL: '10', OWD_CAP_CREDITS_DAY: '60', OWD_CAP_CREDITS_MONTH: '2000' });
    expect(c.vars).toMatchObject({ OWD_CAP_READINGS_VISITOR: '2', OWD_CAP_CREDITS_DAY: '500' });
  });
  it('reads a blank as unset and refuses anything but a whole number, naming the variable and not the value', () => {
    expect(capsFromEnv({ OWD_CAP_READINGS_ALL: '  ' }, '')).toEqual({});
    expect(() => capsFromEnv({ OWD_CAP_READINGS_ALL_STAGING: 'ten-secret' }, '_STAGING')).toThrow(/OWD_CAP_READINGS_ALL_STAGING must be a whole number$/);
    expect(() => capsFromEnv({ OWD_CAP_CREDITS_DAY: '-5' }, '')).toThrow();
    expect(() => capsFromEnv({ OWD_CAP_CREDITS_DAY: '1.5' }, '')).toThrow();
  });
});

describe('the media bucket and the kill switch', () => {
  const ids = { teamDomain: 'fixture.cloudflareaccess.com', policyAud: 'a'.repeat(64) };
  it('binds MEDIA to the shared media bucket in both stages, ids or not', () => {
    for (const c of [renderConfig({ production: {}, staging: {} }), renderConfig({ production: ids, staging: ids })])
      for (const e of [c, c.env.staging]) expect(e.r2_buckets).toEqual([{ binding: 'MEDIA', bucket_name: 'stilldrawn-media' }]);
  });
  it('uses the room entry and runs the room pass every 15 minutes in both stages', () => {
    const c = renderConfig({ production: {}, staging: {} });
    expect(c.main).toBe('./src/worker.ts');
    for (const e of [c, c.env.staging]) expect(e.triggers).toEqual({ crons: ['*/15 * * * *'] });
  });
  it('the local config uses the same entry and cron', () => {
    const local = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'));
    expect([local.main, local.triggers]).toEqual(['./src/worker.ts', { crons: ['*/15 * * * *'] }]);
  });
  it('writes the room closed unless the stage opens it', () => {
    const c = renderConfig(idsFromEnv({ OWD_TEAM_DOMAIN: 'fixture', OWD_POLICY_AUD: 'a'.repeat(64), OWD_POLICY_AUD_STAGING: 'b'.repeat(64), OWD_ROOM_OPEN_STAGING: '1' }));
    expect([c.vars?.OWD_ROOM_OPEN, c.env.staging.vars?.OWD_ROOM_OPEN]).toEqual(['0', '1']);
  });
  it('reads a blank as closed and refuses anything but 0 or 1, naming the variable', () => {
    expect(openFromEnv({ OWD_ROOM_OPEN: ' ' }, '')).toBe('0');
    expect(openFromEnv({ OWD_ROOM_OPEN: ' 1 ' }, '')).toBe('1');
    expect(() => openFromEnv({ OWD_ROOM_OPEN_STAGING: 'true' }, '_STAGING')).toThrow(/^OWD_ROOM_OPEN_STAGING must be 0 or 1$/);
  });
});
