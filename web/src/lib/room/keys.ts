import { createLocalJWKSet, createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';

// Opt-in: true only in a build that says it is local (PUBLIC_OWD_STAGE=local, which the room's e2e build sets). Vite
// inlines PUBLIC_OWD_STAGE, so every other build (staging, production, or the stage unset) has the constant false,
// the local branch folds away, and tools/check-stage.ts proves it did (F5 call 52).
const LOCAL = import.meta.env.PUBLIC_OWD_STAGE === 'local';

const remote = new Map<string, JWTVerifyGetKey>();

/** The keys Access signs with: the team's certs, fetched and cached per isolate by jose. A local build reads a test
 *  JWKS from a var instead, so the e2e runs with no Access. */
export function accessKeys(certsUrl: string, env: Record<string, unknown>): JWTVerifyGetKey {
  if (LOCAL) {
    const jwks = env.LOCAL_ACCESS_JWKS;
    if (typeof jwks !== 'string') throw new Error('a local build needs LOCAL_ACCESS_JWKS');
    return createLocalJWKSet(JSON.parse(jwks));
  }
  let keys = remote.get(certsUrl);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(certsUrl), { timeoutDuration: 5000, cooldownDuration: 30_000, cacheMaxAge: 600_000 });
    remote.set(certsUrl, keys);
  }
  return keys;
}
