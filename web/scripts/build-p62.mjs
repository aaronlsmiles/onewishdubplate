// Builds src/data/p62.json from the P62 records, read-only:
//
//   npm run p62 -w web
//
// The page renders from this file and fetches nothing. It carries the clip list, both counters' events for every clip (the opaque codes are
// resolved through the key and dropped), the shipped column, the blue-strokes pick, and the FINDINGS paragraphs and tables the page prints
// (cut from p62/FINDINGS.md here, so they are the record's own characters; test/p62.test.ts checks each one against the file).
//
// No number is typed in. The sums the page shows are computed from the events (src/lib/p62.ts) and a test holds them to FINDINGS.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(web, '..');
const p62 = resolve(repo, 'p62');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

export const ARMS = ['L', 'Hd', 'Hp', 'C', 'N'];
const COUNTERS = ['opus', 'fable'];

/** Every batch file of one counter, keyed by the opaque code. A code seen twice would be silently shadowed, so it stops the build. */
function counts(folder) {
  const out = new Map();
  for (const f of readdirSync(folder).filter((n) => /^batch-\d+\.json$/.test(n)).sort()) {
    for (const c of json(resolve(folder, f)).clips) {
      if (out.has(c.code)) throw new Error(`${folder}: code ${c.code} twice`);
      out.set(c.code, c);
    }
  }
  return out;
}

const trimEvent = (e) => ({ type: e.type, what: e.what, cell: e.cell, asked: e.asked });

/** { clipId: { opus: [events], fable: [events] } } for one pack. */
function eventsFor(countsRoot, key, stage) {
  const byCounter = Object.fromEntries(COUNTERS.map((n) => [n, counts(resolve(countsRoot, stage, n))]));
  const out = {};
  for (const { clip_id: id, code } of key.stages[stage]) {
    out[id] = {};
    for (const n of COUNTERS) {
      const c = byCounter[n].get(code);
      if (!c) throw new Error(`${stage}/${n}: no counts for ${id} (${code})`);
      out[id][n] = c.events.map(trimEvent);
    }
  }
  return out;
}

/** The blank-line-separated block of FINDINGS that starts with `start`, or the lines from `start` to the next blank line. */
function para(lines, start) {
  const i = lines.findIndex((l) => l.startsWith(start));
  if (i < 0) throw new Error(`FINDINGS: no line starting ${JSON.stringify(start)}`);
  return lines[i];
}

/** The table that follows the first line starting with `after`: [header cells, ...row cells], each cell the record's own text. */
function table(lines, after) {
  let i = lines.findIndex((l) => l.startsWith(after));
  if (i < 0) throw new Error(`FINDINGS: no line starting ${JSON.stringify(after)}`);
  while (!lines[i].startsWith('|')) i += 1;
  const rows = [];
  for (; i < lines.length && lines[i].startsWith('|'); i += 1) {
    if (/^\|[-| ]+\|$/.test(lines[i])) continue;
    rows.push(lines[i].slice(1, -1).split('|').map((c) => c.trim()));
  }
  return rows;
}

/** The bullet lines under the heading `head`, up to the next heading. */
function bullets(lines, head, until) {
  const a = lines.findIndex((l) => l === head);
  const b = lines.findIndex((l, k) => k > a && l.startsWith(until));
  if (a < 0 || b < 0) throw new Error(`FINDINGS: no section ${head} .. ${until}`);
  return lines.slice(a + 1, b).filter((l) => l.startsWith('- '));
}

function findings() {
  const lines = readFileSync(resolve(p62, 'FINDINGS.md'), 'utf8').split('\n');
  const answer = para(lines, '**Not shown at ten wishes.**');
  const lead = '**Not shown at ten wishes.**';
  const tail = answer.slice(answer.indexOf('So this run, at ten wishes and two seeds'), answer.indexOf('nothing here says the medium makes no difference.') + 'nothing here says the medium makes no difference.'.length);
  const rule = para(lines, '**The rule.**').replace(/^\*\*The rule\.\*\* /, '');
  const nextAfter = (head) => lines[lines.findIndex((l) => l === head) + 2];
  return {
    lead,
    tail,
    rule,
    cellLegend: para(lines, 'Each cell reads:'),
    m1Floors: para(lines, '**M1, on inspection.**'),
    m1: table(lines, '**M1, on inspection.**'),
    m2Floors: para(lines, '**M2, at Claude\'s glance.**'),
    m2: table(lines, '**M2, at Claude\'s glance.**'),
    counterDependent: para(lines, '**Counter-dependent**'),
    a: { heading: 'A. Line art against the two detailed looks', bullets: bullets(lines, '### A. Line art against the two detailed looks', '### B.'), after: para(lines, 'Under §11, no reading is drawn') },
    b: { heading: 'B. The constructed register', bullets: bullets(lines, '### B. The constructed register', '### The one separable') },
    separable: { heading: 'The one separable comparison (description)', text: nextAfter('### The one separable comparison (description)') },
    floor: { heading: 'The noise floor', text: para(lines, 'On M1 the painted arm sets the floor.') },
    // The paragraph's first three sentences; its last (the promotions Fable listed) is a count the page does not explain.
    blueStrokes: para(lines, 'The construction strokes were mostly kept').replace(/(No rule was registered on it\.).*$/, '$1'),
    m4: table(lines, '**The blue strokes (M4).**'),
    armSums: table(lines, '| | L | Hd | Hp | C | N |'),
  };
}

/** The figure's wish and seed. Picked by eye from the clips where both counters give C "kept" and N "erased": s05's birds add nothing blue of their own
 *  (s01's rain and s02's river do), N's last frame holds no blue at all and C's holds 9,214 of its 16,930. The fates below are checked, so a changed record stops the build. */
/** The enlarged detail's window, in the 1280x720 frame: the 320x180 window with the most blue in both first frames (C 3,280 px, N 2,588) among those where C's last
 *  frame keeps at least 60% of its blue (2,015) and N's holds 15% or less (0). scripts/p62-blue-region.py finds it; the detail is cut from this window. */
const BLUE_PICK = { wish: 's05', seed: 1, region: { x: 180, y: 400, w: 320, h: 180, of: [1280, 720] } };

function bluePick() {
  const m4 = json(resolve(p62, 'runs/findings/m4-and-sample.json')).m4_clips;
  const run = (arm) => `${arm}-${BLUE_PICK.wish}-seed${(BLUE_PICK.seed === 1 ? 6200 : 6300) + Number(BLUE_PICK.wish.slice(1))}`;
  const c = m4[run('C')];
  const n = m4[run('N')];
  if (![c.fable.guides, c.opus.guides].every((f) => f === 'kept') || ![n.fable.guides, n.opus.guides].every((f) => f === 'erased')) {
    throw new Error(`the blue-strokes pick ${BLUE_PICK.wish} seed ${BLUE_PICK.seed} no longer has C kept and N erased by both counters`);
  }
  return { ...BLUE_PICK, c: { fable: c.fable.guides, opus: c.opus.guides, bluePx: c.blue_px }, n: { fable: n.fable.guides, opus: n.opus.guides, bluePx: n.blue_px } };
}

function build() {
  const swap = json(resolve(p62, 'runs/swap-run/clips.json')).clips;
  const key = json(resolve(p62, 'runs/packs/key.json'));
  const events = eventsFor(resolve(p62, 'runs/counts'), key, 'inspect');

  const wishes = [];
  const clips = {};
  for (const c of swap.sort((a, b) => a.id.localeCompare(b.id))) {
    if (!wishes.some((w) => w.id === c.wish_id)) wishes.push({ id: c.wish_id, text: c.wish });
    // 62xx is the first seed, 63xx the second (the registration's §5).
    const seed = Math.floor(c.seed / 100) === 62 ? 1 : 2;
    clips[`${c.wish_id}-${c.arm}-${seed}`] = { arm: c.arm, wish: c.wish_id, seed, run: c.seed, events: events[c.id] };
  }
  wishes.sort((a, b) => a.id.localeCompare(b.id));

  // P02 as shipped: one clip a wish, chained; each links to the replay's node of the same wish (matched by the wish's own words).
  const world = json(resolve(web, 'src/data/world.json'));
  const skey = json(resolve(p62, 'runs/shipped/key.json'));
  const shipEvents = eventsFor(resolve(p62, 'runs/counts/shipped'), skey, 'inspect');
  const shipped = {};
  for (const c of json(resolve(p62, 'runs/shipped/clips.json')).clips) {
    const nodes = world.nodes.filter((n) => n.wish.text === c.wish);
    if (nodes.length !== 1) throw new Error(`shipped ${c.id}: ${nodes.length} replay nodes carry the wish ${JSON.stringify(c.wish)}`);
    const node = nodes[0];
    // The file is the one the counters were shown. For n010 that is the take the replay later replaced (MEDIA.md lists it as superseded, still on the host).
    const file = c.path.slice(c.path.lastIndexOf('/') + 1);
    shipped[c.wish_id] = { wish: c.wish_id, node: node.id, file, events: shipEvents[c.id] };
  }

  return { version: 1, arms: ARMS, wishes, clips, shipped, blue: bluePick(), findings: findings() };
}

const data = build();
writeFileSync(resolve(web, 'src/data/p62.json'), `${JSON.stringify(data)}\n`);
console.log(`${Object.keys(data.clips).length} clips, ${Object.keys(data.shipped).length} shipped, ${data.wishes.length} wishes`);
