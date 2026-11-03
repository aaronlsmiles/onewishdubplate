// The Worker's arbiter: the engine's client over the Anthropic SDK (which runs in workerd on fetch), with the laws
// bundled at build time. The key comes from the Worker's env at call time, never from import.meta.env.
import { anthropicClient, newSdk, type ArbiterClient } from '@owd/engine/arbiter';
import laws from '../../../../laws.md?raw';

/** laws.md as the engine's CLI reads it (laws-node.ts), bundled so the Worker reads no file. */
export const LAWS: string = laws;

/** The base URL is pinned so no environment variable can point the key somewhere else. */
export const ANTHROPIC_BASE = 'https://api.anthropic.com';

/** A client for this env's key, or null when the key is missing (the room then stays closed). `doFetch` is for tests: a
 *  stand-in fetch, so the SDK's real request can be checked without a network. */
export function arbiterFor(env: { ANTHROPIC_API_KEY?: unknown }, doFetch?: typeof fetch): ArbiterClient | null {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (typeof apiKey !== 'string' || apiKey.trim() === '') return null;
  return anthropicClient(newSdk({ apiKey, baseURL: ANTHROPIC_BASE, ...(doFetch ? { fetch: doFetch } : {}) }));
}
