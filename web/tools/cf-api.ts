// The command line the stage scripts call (tools/stage.sh, deploy.sh, d1-ids.sh, d1-migrate.sh). The Cloudflare API client
// itself, and the room's D1 names, are the engine's (@owd/engine/cf-api): there is one copy, and this file only parses
// arguments and sets exit codes. The token and the account id come from the environment (op run).
import { cfFromEnv, createD1, d1IdByName, D1NotFoundError, D1_NOT_FOUND_EXIT, maskApiIds } from '@owd/engine/cf-api';
import { isMain } from './is-main.ts';

/** The exit code `d1-id` ends with for a failure: 3 when the database was not found, 1 for anything else. */
export const d1IdExitCode = (e: unknown): number => (e instanceof D1NotFoundError ? D1_NOT_FOUND_EXIT : 1);

/** d1-id is for capturing ($(...)), so it prints an id to a terminal only when asked with --print. */
export const d1IdMayPrint = (stdoutIsTTY: boolean | undefined, print: boolean): boolean => !stdoutIsTTY || print;

// node tools/cf-api.ts d1-id <name> [--print]  prints the id for a caller to capture (tools/stage.sh never echoes it);
//                                             prints an id only when stdout is not a terminal, or with --print.
//                                             Exit 0 found, 3 no such database, 1 any other failure.
// node tools/cf-api.ts d1-create <name>        creates the database, prints no id
/** The command line without --print: which command, its name argument, anything left over. */
export function parseCli(args: string[]): { print: boolean; cmd?: string | undefined; name?: string | undefined; rest: string[] } {
  const [cmd, name, ...rest] = args.filter((a) => a !== '--print');
  return { print: args.includes('--print'), cmd, name, rest };
}
/** The exit code for a failure of `cmd`: d1-id tells a missing database (3) from any other failure (1). */
export const cliExitCode = (cmd: string | undefined, e: unknown): number => (cmd === 'd1-id' ? d1IdExitCode(e) : 1);

if (isMain(import.meta.url)) {
  const { print, cmd, name, rest } = parseCli(process.argv.slice(2));
  try {
    if (rest.length || (print && cmd !== 'd1-id')) throw new Error('usage: node tools/cf-api.ts d1-id <name> [--print] | d1-create <name>');
    if (cmd === 'd1-id' && !d1IdMayPrint(process.stdout.isTTY, print)) {
      console.error('d1-id prints an id: capture it with $(...), or pass --print to show it on this terminal');
      process.exit(2);
    }
    const cf = cfFromEnv();
    if (cmd === 'd1-id' && name) process.stdout.write(`${await d1IdByName(cf, name)}\n`);
    else if (cmd === 'd1-create' && name) {
      await createD1(cf, name);
      console.log(`created D1 database ${name}`);
    } else {
      console.error('usage: node tools/cf-api.ts d1-id|d1-create <name>');
      process.exit(2);
    }
  } catch (e) {
    console.error(maskApiIds((e as Error).message));
    process.exit(cliExitCode(cmd, e));
  }
}
