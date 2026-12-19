import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// The break-ui harness (dev and tests only): OWD_WORST=1 swaps the page's world for test/worst/world.ts's worst case (and the line art test's data for test/worst/p62-json.ts), at the
// same boundary the real data enters (src/data/world.json), and builds into dist-worst/ (the page is prerendered into dist-worst/client, which the
// harness serves; the room's on-demand routes need the adapter to build at all). Without the flag nothing of it is in the build.
const worst = process.env.OWD_WORST === '1';

export default defineConfig({
  // The adapter's Vite plugin refuses to start under Vitest (getViteConfig), so tests run without it.
  // No Astro sessions and no runtime image service, so the default SESSION KV and IMAGES bindings are switched off.
  // A stage build (tools/stage.sh) points the adapter at the generated wrangler.stage.jsonc through OWD_WRANGLER_CONFIG.
  adapter: process.env.VITEST ? undefined : cloudflare({ imageService: 'passthrough', ...(process.env.OWD_WRANGLER_CONFIG ? { configPath: process.env.OWD_WRANGLER_CONFIG } : {}) }),
  session: { driver: 'null' },
  // The room's policy (src/lib/room/headers.ts) allows no inline script and no inline style, so nothing is inlined: every stylesheet is a linked file,
  // and so is every island (Vite's assetsInlineLimit of 0 stops Astro inlining a small bundle into the page).
  // format 'file' puts the line art test at /does-line-art-hide-less (a directory build would redirect it to a trailing slash on the static host).
  build: { inlineStylesheets: 'never', format: 'file' },
  vite: {
    build: { assetsInlineLimit: 0 },
    ...(worst && { resolve: { alias: [
      { find: /^.*\/data\/world\.json$/, replacement: fileURLToPath(new URL('./test/worst/world-json.ts', import.meta.url)) },
      { find: /^.*\/data\/p62\.json$/, replacement: fileURLToPath(new URL('./test/worst/p62-json.ts', import.meta.url)) },
    ] } }),
  },
  ...(worst && { outDir: './dist-worst' }),
});
