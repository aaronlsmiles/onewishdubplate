// The Worker's secrets are read from its env at run time only. Astro and Vite inline import.meta.env at build time, and
// the stage build runs under op run with the model keys in its environment, so a secret read that way would be baked
// into the bundle. This scans every server-side source under src/ for it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SECRET_NAMES } from '../../../tools/check-stage.ts';

const SRC = fileURLToPath(new URL('../../', import.meta.url));

function* sources(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (/\.(ts|mts|js|mjs|astro)$/.test(n) && !/\.test\.ts$/.test(n)) yield p;
  }
}

/** Comments say "never import.meta.env" often enough; only code counts. */
const stripComments = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`])\/\/.*$/gm, '$1');

/** What is wrong with one file's text: a secret read through import.meta.env (by name, destructured or by index), or
 *  any computed import.meta.env[...] read, which could reach one by a name built at run time. */
export function envSecretReads(text: string): string[] {
  const code = stripComments(text);
  const bad: string[] = [];
  if (/import\.meta\.env\s*\[/.test(code)) bad.push('import.meta.env[...]');
  if (/import\.meta\.env\b/.test(code)) {
    for (const name of SECRET_NAMES) if (new RegExp(`\\b${name}\\b`).test(code)) bad.push(name);
    if (/[{,]\s*\.\.\.\w+\s*}\s*=\s*import\.meta\.env/.test(code) || /=\s*import\.meta\.env\s*[;\n]/.test(code)) bad.push('import.meta.env taken whole');
  }
  return bad;
}

describe('no secret through import.meta.env', () => {
  it('no server module under src/ reads one', () => {
    const found: Record<string, string[]> = {};
    let n = 0;
    for (const f of sources(SRC)) {
      n++;
      const bad = envSecretReads(readFileSync(f, 'utf8'));
      if (bad.length) found[relative(SRC, f)] = bad;
    }
    expect(n).toBeGreaterThan(20);
    expect(found).toEqual({});
  });

  it('catches each way of writing one (self-check)', () => {
    for (const name of SECRET_NAMES) {
      expect(envSecretReads(`const k = import.meta.env.${name};`)).toContain(name);
      expect(envSecretReads(`const { ${name} } = import.meta.env;`)).toContain(name);
    }
    expect(envSecretReads("const k = import.meta.env['ANTHROPIC' + '_API_KEY'];")).toContain('import.meta.env[...]');
    expect(envSecretReads('const all = import.meta.env;\n')).toContain('import.meta.env taken whole');
    expect(envSecretReads("const LOCAL = import.meta.env.PUBLIC_OWD_STAGE === 'local';")).toEqual([]);
    expect(envSecretReads('// never import.meta.env.ANTHROPIC_API_KEY\nconst k = env.ANTHROPIC_API_KEY;')).toEqual([]);
  });
});
