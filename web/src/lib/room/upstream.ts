// Where the Worker's two upstream clients send their requests. Both are pinned to the real APIs, so no variable can point a key somewhere else, with one
// exception: a build that says it is local (PUBLIC_OWD_STAGE=local, which the room's e2e build sets) may point them at the e2e's fake servers, on this machine only.
// Vite inlines PUBLIC_OWD_STAGE, so in every other build the constant is false, the overrides below fold away, and tools/check-stage.ts proves it did
// (the way it proves the local Access keys folded away in keys.ts).
import { RUNWAY_API_BASE } from '@owd/engine/runway';

/** The real Anthropic API. */
export const ANTHROPIC_BASE = 'https://api.anthropic.com';

const LOCAL = import.meta.env.PUBLIC_OWD_STAGE === 'local';
/** A local fake server is on this machine, over plain http, and nothing else. */
export const LOCAL_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;

/** Where the arbiter's requests go: the pinned API, or in a local build only, the e2e's fake (a var of the local config). */
export function anthropicBase(env: { LOCAL_ANTHROPIC_BASE?: unknown }): string {
  if (LOCAL) {
    const base = env.LOCAL_ANTHROPIC_BASE;
    if (typeof base === 'string' && LOCAL_ORIGIN.test(base)) return base;
  }
  return ANTHROPIC_BASE;
}

/** Where Runway's requests go: the pinned API, or in a local build only, the e2e's fake (a var of the local config). */
export function runwayBase(env: { LOCAL_RUNWAY_BASE?: unknown }): string {
  if (LOCAL) {
    const base = env.LOCAL_RUNWAY_BASE;
    if (typeof base === 'string' && LOCAL_ORIGIN.test(base)) return base;
  }
  return RUNWAY_API_BASE;
}

/** The address a finished draft has on the e2e's fake Runway. The real Runway serves its outputs from its own hosts; a local build reads this one from the fake server. */
export const FAKE_OUTPUT = 'https://runway-output.test/';

/** Where a draft's output is fetched from: the address Runway gave, or in a local build only, a fake output's place on the fake server. */
export function outputUrl(url: string, env: { LOCAL_RUNWAY_BASE?: unknown }): string {
  if (LOCAL && url.startsWith(FAKE_OUTPUT)) {
    const base = env.LOCAL_RUNWAY_BASE;
    if (typeof base === 'string' && LOCAL_ORIGIN.test(base)) return `${base}/output/${url.slice(FAKE_OUTPUT.length)}`;
  }
  return url;
}
