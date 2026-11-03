import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// The break-ui harness (dev and tests only): OWD_WORST=1 swaps the page's world for test/worst/world.ts's worst case, at the
// same boundary the real data enters (src/data/world.json), and builds a plain static site into dist-worst/. Without the flag
// nothing of it is in the build.
const worst = process.env.OWD_WORST === '1';

export default defineConfig({
  // The adapter's Vite plugin refuses to start under Vitest (getViteConfig), so tests run without it.
  // No Astro sessions and no runtime image service, so the default SESSION KV and IMAGES bindings are switched off.
  // A stage build (tools/stage.sh) points the adapter at the generated wrangler.stage.jsonc through OWD_WRANGLER_CONFIG.
  adapter: process.env.VITEST || worst ? undefined : cloudflare({ imageService: 'passthrough', ...(process.env.OWD_WRANGLER_CONFIG ? { configPath: process.env.OWD_WRANGLER_CONFIG } : {}) }),
  session: { driver: 'null' },
  ...(worst && {
    outDir: './dist-worst',
    vite: { resolve: { alias: [{ find: /^.*\/data\/world\.json$/, replacement: fileURLToPath(new URL('./test/worst/world-json.ts', import.meta.url)) }] } },
  }),
});
