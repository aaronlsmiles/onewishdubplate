import { describe, expect, it } from 'vitest';
import { CfError, D1NotFoundError } from '@owd/engine/cf-api';
import { cliExitCode, d1IdExitCode, d1IdMayPrint, parseCli } from './cf-api.ts';

describe('d1-id', () => {
  it('exits 3 for a missing database and 1 for any other failure', () => {
    expect(d1IdExitCode(new D1NotFoundError('none'))).toBe(3);
    expect(d1IdExitCode(new CfError(500, [], 'x'))).toBe(1);
    expect(d1IdExitCode(new Error('x'))).toBe(1);
  });
  it('decides the exit code from the command, wherever --print sits', () => {
    for (const argv of [['d1-id', 'x'], ['--print', 'd1-id', 'x'], ['d1-id', '--print', 'x'], ['d1-id', 'x', '--print']]) {
      const { cmd, name, rest, print } = parseCli(argv);
      expect([cmd, name, rest, print]).toEqual(['d1-id', 'x', [], argv.includes('--print')]);
      expect(cliExitCode(cmd, new D1NotFoundError('none'))).toBe(3);
      expect(cliExitCode(cmd, new Error('other'))).toBe(1);
    }
    expect(cliExitCode('d1-create', new D1NotFoundError('none'))).toBe(1);
    expect(cliExitCode(undefined, new Error('x'))).toBe(1);
  });
  it('prints an id only into a pipe, or to a terminal with --print', () => {
    expect(d1IdMayPrint(undefined, false)).toBe(true);
    expect(d1IdMayPrint(true, false)).toBe(false);
    expect(d1IdMayPrint(true, true)).toBe(true);
  });
});
