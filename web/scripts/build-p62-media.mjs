// Stills and web clip copies for the line art test page.
//
//   npm run p62:media -w web              (both; skips what exists)
//   npm run p62:media -w web -- --stills   or   --clips   or   --force
//
// Stills -> public/p62/ (committed): WebP at 384 and 768 px wide.
//   <arm>/<wish>-s<seed>-last-<w>.webp   the last frame of each of the 100 clips
//   <arm>/first-<w>.webp                 the look's first frame, cut from its first clip. All twenty clips of a look start from one picture: each clip's own
//                                        frame 0 differs from it by a constant tone shift and nothing else (checked, mean difference within 0.2 across the arm's 20),
//                                        so one file stands for them, in the grid's head row and in the viewer
//   detail/<arm>-<wish>-s<seed>-last.webp   the blue strokes figure's enlarged window (src/data/p62.json blue.region) of the Guides and Scrambled last frames, at twice the frame's pixels
//   P02/<wish>-first-<w>.webp, -last-<w>.webp   the ten shipped clips the counters saw (chained: each starts where the last ended, so each has its own)
// Clips -> .p62-media/<arm>/<wish>-seed<seed>.mp4 (gitignored): 960x540 H.264, faststart, no audio. tools/media.py p62 puts them on the media host.
//
// Last frames are the committed PNGs under p62/runs/clips; first frames are cut from the mp4s. This machine's ffmpeg has no libwebp, so cwebp writes the WebP.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(web, '..');
const p62 = resolve(repo, 'p62');
const pub = resolve(web, 'public/p62');
const media = resolve(web, '.p62-media');
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const doStills = !args.has('--clips');
const doClips = !args.has('--stills');
const SIZES = [384, 768];
// 768 px is the viewer's size: the hatching does not compress, so it takes a lower quality to keep the folder near 8 MB.
const QUALITY = { 384: '70', 768: '60' };

const clips = JSON.parse(readFileSync(resolve(p62, 'runs/swap-run/clips.json'), 'utf8')).clips;
const shipped = JSON.parse(readFileSync(resolve(p62, 'runs/shipped/clips.json'), 'utf8')).clips;
const tmp = mkdtempSync(resolve(tmpdir(), 'p62-media-'));

const sh = (cmd, a) => execFileSync(cmd, a, { stdio: ['ignore', 'ignore', 'inherit'] });
const fresh = (path) => !force && existsSync(path) && statSync(path).size > 0;

/** `png` to <dest-stem>-<w>.webp at each size; the drawing preset is cwebp's own for line art. */
function webps(png, stem) {
  for (const w of SIZES) {
    const out = `${stem}-${w}.webp`;
    if (fresh(out)) continue;
    mkdirSync(dirname(out), { recursive: true });
    sh('cwebp', ['-quiet', '-q', QUALITY[w], '-preset', 'drawing', '-m', '6', '-resize', String(w), '0', png, '-o', out]);
  }
}

function firstFrame(mp4, png) {
  sh('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-frames:v', '1', png]);
}

function lastFrame(mp4, png) {
  // The shipped clips' last frames: the one the replay's export already made (world/frames, local), else the last frame decoded.
  const made = resolve(repo, 'world/frames', `${mp4.slice(mp4.lastIndexOf('/') + 1, -4)}-last.png`);
  if (existsSync(made)) return made;
  sh('ffmpeg', ['-v', 'error', '-y', '-sseof', '-0.5', '-i', mp4, '-update', '1', '-frames:v', '9999', png]);
  return png;
}

if (doStills) {
  const seen = new Set();
  for (const c of clips) {
    const seed = Math.floor(c.seed / 100) === 62 ? 1 : 2;
    const mp4 = resolve(repo, c.path);
    if (!seen.has(c.arm)) {
      seen.add(c.arm);
      const stem = resolve(pub, c.arm, 'first');
      if (SIZES.some((w) => !fresh(`${stem}-${w}.webp`))) { firstFrame(mp4, resolve(tmp, 'first.png')); webps(resolve(tmp, 'first.png'), stem); }
    }
    webps(resolve(p62, 'runs/clips', c.arm, `${c.wish_id}-seed${c.seed}-last.png`), resolve(pub, c.arm, `${c.wish_id}-s${seed}-last`));
  }
  for (const c of shipped) {
    const stem = resolve(pub, 'P02', c.wish_id);
    const tmpFirst = resolve(tmp, 'sfirst.png');
    if (SIZES.some((w) => !fresh(`${stem}-first-${w}.webp`))) { firstFrame(c.path, tmpFirst); webps(tmpFirst, `${stem}-first`); }
    webps(lastFrame(c.path, resolve(tmp, 'slast.png')), `${stem}-last`);
  }
  const { blue } = JSON.parse(readFileSync(resolve(web, 'src/data/p62.json'), 'utf8'));
  const { x, y, w, h } = blue.region;
  for (const arm of ['C', 'N']) {
    const out = resolve(pub, 'detail', `${arm}-${blue.wish}-s${blue.seed}-last.webp`);
    if (fresh(out)) continue;
    mkdirSync(dirname(out), { recursive: true });
    const crop = resolve(tmp, 'detail.png');
    const run = (blue.seed === 1 ? 6200 : 6300) + Number(blue.wish.slice(1));
    sh('ffmpeg', ['-v', 'error', '-y', '-i', resolve(p62, 'runs/clips', arm, `${blue.wish}-seed${run}-last.png`), '-vf', `crop=${w}:${h}:${x}:${y},scale=${w * 2}:${h * 2}:flags=lanczos`, crop]);
    sh('cwebp', ['-quiet', '-q', '75', '-preset', 'drawing', '-m', '6', crop, '-o', out]);
  }
  console.log(`stills: ${clips.length + seen.size + shipped.length * 2} frames at ${SIZES.join(' and ')} px in public/p62`);
}

if (doClips) {
  let n = 0;
  for (const c of clips) {
    const out = resolve(media, c.arm, `${c.wish_id}-seed${c.seed}.mp4`);
    if (fresh(out)) continue;
    mkdirSync(dirname(out), { recursive: true });
    sh('ffmpeg', ['-v', 'error', '-y', '-i', resolve(repo, c.path), '-an', '-vf', 'scale=960:540:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
    n += 1;
  }
  console.log(`clips: ${n} encoded into .p62-media (${clips.length} in all)`);
}

rmSync(tmp, { recursive: true, force: true });
