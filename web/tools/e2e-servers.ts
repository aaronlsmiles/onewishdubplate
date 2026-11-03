// The room's local e2e servers (sub-plan D4a): one built Worker, run once per scenario on its own port with its own local D1 and R2,
// because the visitors' lane belongs to the whole room, so a lane of 0, 1, 3 and 12 wishes needs four rooms. The fifth is the one the flows change; the sixth and seventh are the break-ui rooms (every difficult wish and ten forks; twelve wishes with two forks).
import type { Scenario } from './e2e-seed.ts';

export interface E2eServer { name: Scenario; port: number; /** `--var` overrides on top of wrangler.e2e.jsonc. */ vars: Record<string, string> }

export const BASE_PORT = 4401;
export const SERVERS: E2eServer[] = [
  { name: 'closed', port: BASE_PORT, vars: { OWD_ROOM_OPEN: '0' } },
  { name: 'one', port: BASE_PORT + 1, vars: {} },
  { name: 'three', port: BASE_PORT + 2, vars: {} },
  { name: 'twelve', port: BASE_PORT + 3, vars: {} },
  { name: 'flow', port: BASE_PORT + 4, vars: {} },
  { name: 'worst', port: BASE_PORT + 5, vars: {} },
  { name: 'twoforks', port: BASE_PORT + 6, vars: {} },
];
export const portOf = (name: Scenario): number => SERVERS.find((s) => s.name === name)!.port;

/** Relative to the web folder. */
export const STATE_DIR = '.wrangler/e2e-state';
export const CONFIG = 'wrangler.e2e.jsonc';
export const WORKER_NAME = 'owd-e2e';
export const D1_NAME = 'owd-room-e2e';
export const BUCKET = 'owd-media-e2e';

/** The command that starts one server, from the web folder. */
export function serverCommand(s: E2eServer): string {
  const vars = Object.entries(s.vars).map(([k, v]) => `--var ${k}:${v}`).join(' ');
  return `npx wrangler dev -c dist/server/wrangler.json --port ${s.port} --inspector-port ${s.port + 100} --persist-to ${STATE_DIR}/${s.name} ${vars}`.trim();
}
