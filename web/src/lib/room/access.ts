import { jwtVerify, type JWTVerifyGetKey } from 'jose';

/** <team>.cloudflareaccess.com, one DNS label for the team. */
export const TEAM_RE = /^[a-z0-9-]{1,63}\.cloudflareaccess\.com$/;
/** An Access application's audience tag. */
export const AUD_RE = /^[a-f0-9]{64}$/;

export interface AccessConfig { issuer: string; audience: string; certsUrl: string }

/** A verified token that is still not one the room accepts (wrong type, no usable email). A plain class: Node loads
 *  this module strip-only (the stage tools import it). */
export class AccessTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccessTokenError';
  }
}

/** How the room writes an email, as D1 stores it: ASCII whitespace (space, tab, CR, LF) trimmed and A-Z lowercased,
 *  nothing else. String trim() and toLowerCase() would fold Unicode (U+212A KELVIN SIGN to 'k', a no-break space
 *  trimmed), so a look-alike could match an invited email. The gate hashes this form (identity.ts). */
export const normAccessEmail = (raw: string): string =>
  raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').replace(/[A-Z]+/g, (c) => c.toLowerCase());

/** What the gate accepts as an email once normalised: printable ASCII only, exactly one @, MAX_EMAIL_LENGTH characters
 *  at most. */
export const ACCESS_EMAIL_RE = /^[\x21-\x3f\x41-\x7e]+@[\x21-\x3f\x41-\x7e]+$/;
export const MAX_EMAIL_LENGTH = 254;

/** The issuer, audience and certs URL from the Worker's vars, or null when either is missing or malformed (the gate
 *  then fails closed). The JWKS URL comes from the issuer. */
export function accessConfig(env: { TEAM_DOMAIN?: unknown; POLICY_AUD?: unknown }): AccessConfig | null {
  const team = typeof env.TEAM_DOMAIN === 'string' ? env.TEAM_DOMAIN.trim().toLowerCase() : '';
  const aud = typeof env.POLICY_AUD === 'string' ? env.POLICY_AUD.trim().toLowerCase() : '';
  if (!TEAM_RE.test(team) || !AUD_RE.test(aud)) return null;
  const issuer = `https://${team}`;
  return { issuer, audience: aud, certsUrl: `${issuer}/cdn-cgi/access/certs` };
}

/** The viewer's email from a verified Access application token, normalised (normAccessEmail) and printable ASCII; throws on anything else (jose's errors
 *  for a bad token, AccessTokenError for a good token of the wrong kind). RS256 only; issuer and audience pinned;
 *  exp and iat required; exp and nbf checked with a 30 s tolerance. The email comes only from the token,
 *  never from Cf-Access-Authenticated-User-Email. */
export async function verifyAccess(token: string, cfg: AccessConfig, keys: JWTVerifyGetKey, now: number): Promise<string> {
  const { payload } = await jwtVerify(token, keys, {
    issuer: cfg.issuer, audience: cfg.audience, algorithms: ['RS256'], currentDate: new Date(now), clockTolerance: 30,
    requiredClaims: ['exp', 'iat'],
  });
  if (payload.type !== 'app') throw new AccessTokenError('not an Access application token');
  const email = typeof payload.email === 'string' ? normAccessEmail(payload.email) : '';
  if (email.length > MAX_EMAIL_LENGTH || !ACCESS_EMAIL_RE.test(email)) throw new AccessTokenError('the token carries no usable email');
  return email;
}
