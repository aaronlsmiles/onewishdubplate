// The one list of identifier values the stage tools look for, normalised once, the way gen-wrangler writes them.
// check-stage (nothing ships), mask-ids (wrangler's output) and tracked-ids (nothing committed) all read it.
import { normPolicyAud, normTeamDomain, trimId } from './gen-wrangler.ts';

export const MIN_ID_LENGTH = 8;
type Env = Record<string, string | undefined>;

/** CR and LF are removed wherever they sit (an op field pasted with a line break), never a reason to skip a value. */
const noBreaks = (v: string | undefined): string | undefined => v?.replace(/[\r\n]/g, '');

/** The account id and both D1 ids trimmed; both Access audiences trimmed and lower case (normPolicyAud); with
 *  `team`, the team's Access host (normTeamDomain): a bare team name is ordinary text, the host is not. Values shorter
 *  than 8 characters are dropped, and repeats. Compare them case-insensitively. */
export function identifierValues(env: Env, { team }: { team: boolean }): string[] {
  const vals = [
    trimId(noBreaks(env.CLOUDFLARE_ACCOUNT_ID)), trimId(noBreaks(env.OWD_D1_ID)), trimId(noBreaks(env.OWD_D1_ID_STAGING)),
    normPolicyAud(noBreaks(env.OWD_POLICY_AUD)), normPolicyAud(noBreaks(env.OWD_POLICY_AUD_STAGING)),
    team ? normTeamDomain(noBreaks(env.OWD_TEAM_DOMAIN)) : undefined,
  ];
  return [...new Set(vals.filter((v): v is string => !!v && v.length >= MIN_ID_LENGTH))];
}

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

/** One RegExp of the values (MIN_ID_LENGTH or longer, each once, the longest first so an alternation masks a value
 *  before any value it contains), escaped as literals; null when none is long enough. check-stage (flags 'i', no g:
 *  test() keeps no state) and mask-ids (flags 'gi') both build theirs here. */
export function idPattern(values: string[], flags: string): RegExp | null {
  const vals = [...new Set(values.filter((v) => v.length >= MIN_ID_LENGTH))].sort((a, b) => b.length - a.length);
  return vals.length ? new RegExp(vals.map(escapeRe).join('|'), flags) : null;
}
