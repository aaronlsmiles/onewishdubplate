import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { D1_NAMES } from './gen-wrangler.ts';

// The D1 database names are written out by hand in two shell scripts (d1-ids.sh, sourced by stage.sh and deploy.sh,
// and d1-migrate.sh). Read each script's text and check its names,
// stage by stage, against D1_NAMES, so a rename can't miss one.
const text = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const one = (src: string, re: RegExp): string => {
  const m = [...src.matchAll(re)];
  expect(m, String(re)).toHaveLength(1);
  return m[0][1];
};
/** Every name in the script that looks like one of ours, so a stray extra name fails too. */
const all = (src: string) => [...new Set(src.match(/onewishdubplate-room[A-Za-z0-9_-]*/g) ?? [])].sort();
const want = Object.values(D1_NAMES).sort();

describe('the D1 names in the shell scripts are D1_NAMES', () => {
  it('d1-ids.sh (sourced by stage.sh and deploy.sh) picks each stage its own name, and the other stage the other', () => {
    const s = text('d1-ids.sh');
    const m = s.match(/if \[ "\$stage" = production \]; then\s+name=([^;\s]+); var=OWD_D1_ID; other=([^;\s]+); ovar=OWD_D1_ID_STAGING\s+else\s+name=([^;\s]+); var=OWD_D1_ID_STAGING; other=([^;\s]+); ovar=OWD_D1_ID\s+fi/);
    expect(m).not.toBeNull();
    expect({ production: m![1], staging: m![3] }).toEqual(D1_NAMES);
    expect({ production: m![4], staging: m![2] }).toEqual(D1_NAMES);
    expect(all(s)).toEqual(want);
  });
  it.each(['stage.sh', 'deploy.sh'])('%s names no D1 database itself: it sources d1-ids.sh', (name) => {
    const s = text(name);
    expect(all(s)).toEqual([]);
    expect(s).toContain('. tools/d1-ids.sh');
  });
  it('d1-migrate.sh picks each stage its own name', () => {
    const s = text('d1-migrate.sh');
    expect({
      staging: one(s, /^\s*staging\) name=([^;\s]+);/gm),
      production: one(s, /^\s*production\) name=([^;\s]+);/gm),
    }).toEqual(D1_NAMES);
    expect(all(s)).toEqual(want);
  });
});

// engine witness (engine/src/promote.ts) reads the room's D1 over the same API; it cannot import gen-wrangler (the
// engine stays free of the web app), so it keeps its own two names. They must be these.
describe('engine witness names the same D1 databases', () => {
  it('promote.ts D1_NAMES equals D1_NAMES', async () => {
    const { D1_NAMES: engine } = await import('../../engine/src/promote.ts');
    expect(engine).toEqual(D1_NAMES);
  });
});

// engine room hide moves a row to hidden with its own SQL (engine/src/promote.ts HIDE_SQL), for the same reason; its
// from-statuses must be the ones the Worker's own moves allow.
describe('engine room hide moves from the statuses db.ts allows', () => {
  it('promote.ts HIDE_FROM equals MOVES_INTO.hidden, and hidden stays out of the lane', async () => {
    const { HIDE_FROM, HIDE_SQL } = await import('../../engine/src/promote.ts');
    const { LANE_STATUSES, MOVES_INTO } = await import('../src/lib/room/db.ts');
    expect([...HIDE_FROM].sort()).toEqual([...MOVES_INTO.hidden].sort());
    expect(LANE_STATUSES).not.toContain('hidden');
    expect(HIDE_SQL).toContain("SET status = 'hidden'");
  });
});
