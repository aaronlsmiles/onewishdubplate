import { describe, expect, it } from 'vitest';
import { identifierValues, idPattern, MIN_ID_LENGTH } from './ids.ts';

const ENV = {
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
  OWD_D1_ID: '11111111-2222-4333-8444-555555555555',
  OWD_D1_ID_STAGING: '66666666-7777-4888-8999-aaaaaaaaaaaa',
  OWD_POLICY_AUD: 'b'.repeat(64),
  OWD_POLICY_AUD_STAGING: 'c'.repeat(64),
  OWD_TEAM_DOMAIN: 'https://Fixture-Team/',
};
const TEAM_HOST = 'fixture-team.cloudflareaccess.com';
const IDS = Object.values(ENV).slice(0, 5);

describe('identifierValues', () => {
  it('takes the five ids, and the team host only when asked', () => {
    expect(identifierValues(ENV, { team: false }).sort()).toEqual([...IDS].sort());
    expect(identifierValues(ENV, { team: true }).sort()).toEqual([...IDS, TEAM_HOST].sort());
  });
  it('normalises each the way gen-wrangler writes it: D1 ids trimmed, audiences trimmed and lower case, the team as its host', () => {
    const got = identifierValues({
      ...ENV, OWD_D1_ID: ` ${ENV.OWD_D1_ID}\t`, OWD_POLICY_AUD: `  ${ENV.OWD_POLICY_AUD.toUpperCase()} `, OWD_TEAM_DOMAIN: ' FIXTURE-TEAM ',
    }, { team: true });
    expect(got.sort()).toEqual([...IDS, TEAM_HOST].sort());
  });
  it('strips CR and LF anywhere in a value rather than skipping it', () => {
    const got = identifierValues({ OWD_D1_ID: `${ENV.OWD_D1_ID.slice(0, 10)}\r\n${ENV.OWD_D1_ID.slice(10)}\n`, OWD_POLICY_AUD_STAGING: `${ENV.OWD_POLICY_AUD_STAGING}\r` }, { team: false });
    expect(got.sort()).toEqual([ENV.OWD_D1_ID, ENV.OWD_POLICY_AUD_STAGING].sort());
  });
  it(`drops values shorter than ${MIN_ID_LENGTH} characters, unset and blank ones, and repeats`, () => {
    expect(identifierValues({ CLOUDFLARE_ACCOUNT_ID: 'short', OWD_D1_ID: '1234567', OWD_D1_ID_STAGING: '  ', OWD_POLICY_AUD: '12345678', OWD_POLICY_AUD_STAGING: '12345678' }, { team: false }))
      .toEqual(['12345678']);
    expect(identifierValues({}, { team: true })).toEqual([]);
  });
});

// One regex builder for check-stage and mask-ids (round-4 review).
describe('idPattern', () => {
  it('escapes each value, drops short ones and repeats, and puts the longest first', () => {
    const re = idPattern(['team.cloudflareaccess.com', 'team.cloudflareaccess.com.extra', 'aud+(xy)', 'aud+(xy)', 'short'], 'gi')!;
    expect(re.flags).toBe('gi');
    expect(re.source).toBe('team\\.cloudflareaccess\\.com\\.extra|team\\.cloudflareaccess\\.com|aud\\+\\(xy\\)');
    expect('a TEAM.cloudflareaccess.com.extra b teamXcloudflareaccessXcom'.replace(re, '<r>')).toBe('a <r> b teamXcloudflareaccessXcom');
  });
  it('escapes every regex character', () => {
    const v = '.*+?^${}()|[]\\/-x';
    expect(idPattern([v], '')!.test(`a${v}b`)).toBe(true);
  });
  it('is null when nothing is long enough', () => {
    expect(idPattern([], 'i')).toBeNull();
    expect(idPattern(['a'.repeat(MIN_ID_LENGTH - 1), ''], 'i')).toBeNull();
  });
});
