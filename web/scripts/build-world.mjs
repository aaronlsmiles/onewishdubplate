// Task C1. Turns `engine export` output into what the page ships.
//
//   OWD_BANNED_FILE=<path> npm run engine -- export --out web/.world-export     (world.json, frames/ and posters/ as PNG)
//   npm run world -w web                                                          (this script)
//
// world.json goes to src/data/ (imported at build; it carries the prompts, so it is never served from public/).
// - thumbs/<node>.webp  192x108, from the node's billed last frame (shown at 96x54)
// - stills/<node>-<lane>.webp  960 wide, the first frame of each lane's current final (the video poster)
// - src/data/clips.json  the R2 rows (key, bytes, sha256) of every current final, read from MEDIA.md
// The export folder is deleted afterwards. Only the current final of each lane is used by the page.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(web, '..');
const pub = resolve(web, 'public/world');
const exported = resolve(web, '.world-export');
const world = JSON.parse(readFileSync(resolve(exported, 'world.json'), 'utf8'));

const THUMB = { w: 192, h: 108 };
const POSTER_W = 960;
const QUALITY = '80';

// cwebp (brew install webp): this machine's ffmpeg is built without libwebp.
function webp(src, dest, w, h) {
  if (!existsSync(src)) throw new Error(`missing ${src}: run \`npm run engine -- export\` first`);
  execFileSync('cwebp', ['-quiet', '-q', QUALITY, '-resize', String(w), String(h), src, '-o', dest]);
}

mkdirSync(resolve(pub, 'thumbs'), { recursive: true });
mkdirSync(resolve(pub, 'stills'), { recursive: true });

for (const n of world.nodes) {
  const billed = n.lanes.billed;
  webp(resolve(exported, 'frames', basename(billed.frame_out)), resolve(pub, 'thumbs', `${n.id}.webp`), THUMB.w, THUMB.h);
  for (const lane of ['wished', 'billed']) {
    const clip = n.lanes[lane].final;
    webp(resolve(exported, 'posters', `${basename(clip.path, '.mp4')}.png`), resolve(pub, 'stills', `${n.id}-${lane}.webp`), POSTER_W, 0);
  }
}
copyFileSync(resolve(exported, 'world.json'), resolve(web, 'src/data/world.json'));
rmSync(exported, { recursive: true, force: true });

// MEDIA.md's R2 table -> the current finals.
const media = readFileSync(resolve(repo, 'MEDIA.md'), 'utf8');
const rows = [];
for (const line of media.split('\n')) {
  const cells = line.split('|').map((c) => c.trim().replace(/^`|`$/g, ''));
  if (cells.length < 10 || !cells[1]?.startsWith('onewishdubplate/v1/clips/')) continue;
  const [, key, bytes, sha256, node, lane, kind, regen, status] = cells;
  if (kind === 'final' && status === 'current') rows.push({ key, bytes: Number(bytes), sha256, node, lane, regen: Number(regen) });
}
rows.sort((a, b) => a.key.localeCompare(b.key));
writeFileSync(resolve(web, 'src/data/clips.json'), `${JSON.stringify(rows, null, 2)}\n`);
console.log(`${world.nodes.length} thumbs, ${world.nodes.length * 2} stills, ${rows.length} current finals in clips.json`);
