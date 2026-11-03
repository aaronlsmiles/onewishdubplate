import { defineConfig } from '@playwright/test';

// The break-ui harness: the page built from the worst-case world (test/worst/world.ts) into dist-worst/, never the shipped build.
export default defineConfig({
  testDir: './e2e-worst',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4323', reducedMotion: 'reduce' },
  projects: [{ name: 'desktop', use: { viewport: { width: 1440, height: 900 } } }],
  webServer: {
    // Vite's static preview: astro preview detaches into the background here, which the web server check reads as an exit.
    command: 'OWD_WORST=1 npm run build && npx vite preview --outDir dist-worst/client --port 4323 --strictPort',
    url: 'http://localhost:4323',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
