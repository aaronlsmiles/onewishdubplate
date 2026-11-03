import { defineConfig } from '@playwright/test';
import { FAKES_PORT } from './tools/e2e-fakes.ts';
import { SERVERS, serverCommand } from './tools/e2e-servers.ts';

// The room's e2e (sub-plan D4a): the built Worker (PUBLIC_OWD_STAGE=local) with a local D1 and R2 and a test Access key, run once per scenario, beside
// the fake Anthropic and Runway. Nothing leaves this machine. `npm run e2e:room`.
export const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

export default defineConfig({
  testDir: './e2e-room',
  fullyParallel: false,
  // One worker: the flow room's lane and the fake servers are shared, so two flows at once would make each other's readings stale and reset each other's tasks.
  workers: 1,
  reporter: 'list',
  timeout: 90_000,
  use: { reducedMotion: 'no-preference' },
  projects: sizes.flatMap(({ name, width, height }) =>
    (['light', 'dark'] as const).map((colorScheme) => ({ name: `${name}-${colorScheme}`, use: { viewport: { width, height }, colorScheme } })),
  ),
  webServer: [
    {
      // Build the e2e Worker, prepare the keys and the five rooms, then serve the fakes (the first server up is the last thing the others wait for).
      command: 'npm run build:e2e && node tools/e2e-setup.ts && node tools/e2e-fakes.ts',
      url: `http://127.0.0.1:${FAKES_PORT}/health`,
      reuseExistingServer: false,
      timeout: 300_000,
    },
    ...SERVERS.map((s) => ({ command: serverCommand(s), url: `http://localhost:${s.port}/favicon.svg`, reuseExistingServer: false, timeout: 120_000 })),
  ],
});
