// Access tokens for the room e2e, signed with the key tools/e2e-setup.ts made; issuer and audience match wrangler.e2e.jsonc.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importJWK, SignJWT } from 'jose';
import { KEY, ROOT } from '../tools/e2e-setup.ts';

export const HEADER = 'cf-access-jwt-assertion';
export const ISS = 'https://e2e-test.cloudflareaccess.com';
export const AUD = 'e2e' + '0'.repeat(61);
let e2eKey: CryptoKey | undefined;

export async function accessToken(email: string, o: { iss?: string; aud?: string; expIn?: number; type?: string; key?: CryptoKey; kid?: string } = {}): Promise<string> {
  e2eKey ??= (await importJWK(JSON.parse(readFileSync(join(ROOT, KEY), 'utf8')), 'RS256')) as CryptoKey;
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email, type: o.type ?? 'app' }).setProtectedHeader({ alg: 'RS256', kid: o.kid ?? 'e2e' })
    .setIssuer(o.iss ?? ISS).setAudience([o.aud ?? AUD]).setIssuedAt(now).setNotBefore(now).setExpirationTime(now + (o.expIn ?? 600))
    .sign(o.key ?? e2eKey);
}
