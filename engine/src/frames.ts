/**
 * ffmpeg on the node side: the genesis crop, a clip's last frame (the lane's next first frame)
 * and its first frame (the page's poster). Each is one ffmpeg command; nothing is scaled.
 */
import { execFile } from "node:child_process";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** The crop MEDIA.md records for the genesis frame: centre, no scaling, 1344×768 to 1280×720. */
export const GENESIS_CROP = "crop=1280:720:(in_w-1280)/2:(in_h-720)/2";
/**
 * How far before the end the last frame is read from: a whole second, so a clip whose audio runs
 * past its video still has video frames there; `-update 1` keeps overwriting the PNG, so the
 * last frame decoded is the one left.
 */
export const LAST_FRAME_SSEOF = "-1";

export class FrameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FrameError";
  }
}

async function ffmpeg(args: string[], out: string): Promise<void> {
  mkdirSync(dirname(out), { recursive: true });
  // Cleared first, so a stale file from an earlier run never passes for this run's frame.
  try {
    rmSync(out, { force: true });
  } catch (e) {
    throw new FrameError(`cannot clear ${out} before writing it (${(e as NodeJS.ErrnoException).code ?? "error"})`);
  }
  try {
    await run("ffmpeg", ["-v", "error", "-y", ...args, out]);
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") throw new FrameError("ffmpeg is not on PATH (brew install ffmpeg)");
    throw new FrameError(`ffmpeg failed for ${out}: ${(err.stderr ?? err.message).trim().slice(0, 300)}`);
  }
  let size = 0;
  try {
    size = statSync(out).size;
  } catch {
    size = 0;
  }
  if (size === 0) throw new FrameError(`ffmpeg wrote nothing to ${out}`);
}

/** The genesis crop, exactly the command in MEDIA.md (the test pins the bytes to world/frames/genesis.png). */
export function cropGenesis(src: string, out: string): Promise<void> {
  return ffmpeg(["-i", src, "-vf", GENESIS_CROP], out);
}

/** The clip's last video frame as a PNG: decode the last second of the video stream, keep the final frame. */
export function lastFrame(clip: string, out: string): Promise<void> {
  return ffmpeg(["-sseof", LAST_FRAME_SSEOF, "-i", clip, "-map", "0:v:0", "-update", "1"], out);
}

/** The clip's first frame as a PNG (the poster). */
export function firstFrame(clip: string, out: string): Promise<void> {
  return ffmpeg(["-i", clip, "-map", "0:v:0", "-frames:v", "1", "-update", "1"], out);
}
