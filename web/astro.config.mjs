import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  // The adapter's Vite plugin refuses to start under Vitest (getViteConfig), so tests run without it.
  // No Astro sessions and no runtime image service, so the default SESSION KV and IMAGES bindings are switched off.
  adapter: process.env.VITEST ? undefined : cloudflare({ imageService: 'passthrough' }),
  session: { driver: 'null' },
});
