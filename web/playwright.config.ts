import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  // Reduced motion: scrolling to a chosen wish is instant, so a click never chases a page that is still moving.
  use: { baseURL: 'http://localhost:4322', reducedMotion: 'reduce' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4322',
    url: 'http://localhost:4322',
    // Never reuse a server: a stale build would be tested instead.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
