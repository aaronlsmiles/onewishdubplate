/**
 * ffmpeg on the node side: the genesis crop, a clip's last frame (the lane's next first frame)
 * and its first frame (the page's poster). Each is one ffmpeg command; nothing is scaled. The
 * frame the arbiter looks at (sub-plan B3) is scaled only when it is too big to send as it is.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";
import type { ArbiterFrame } from "./arbiter.ts";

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

/** The Messages API's limit on one base64 image: 5 MB. A frame at or past it goes as a JPEG. */
export const ARBITER_IMAGE_MAX = 5 * 1024 * 1024;
/** How wide a frame too big to send as it is is scaled to (sub-plan B3). */
export const ARBITER_JPEG_WIDTH = 1280;

/** The eight bytes every PNG starts with. */
export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface LoadedFrame {
  frame: ArbiterFrame;
  /** sha256 of the file on disk (what the logs record beside the path; never the data). */
  sha256: string;
}

/**
 * The frame at `abs` (`path` is its repo path) ready for the arbiter: the PNG as it is when its
 * base64 is under ARBITER_IMAGE_MAX, else scaled by ffmpeg to ARBITER_JPEG_WIDTH wide as a JPEG.
 */
export async function arbiterFrame(abs: string, path: string): Promise<LoadedFrame> {
  const bytes = readFileSync(abs);
  if (!bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) throw new FrameError(`${path} is not a PNG`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const png = bytes.toString("base64");
  if (png.length < ARBITER_IMAGE_MAX) return { frame: { path, media_type: "image/png", data: png }, sha256 };
  let jpeg: Buffer;
  try {
    const args = ["-v", "error", "-i", abs, "-vf", `scale=${ARBITER_JPEG_WIDTH}:-2`, "-frames:v", "1", "-q:v", "2", "-f", "image2pipe", "-c:v", "mjpeg", "pipe:1"];
    jpeg = (await run("ffmpeg", args, { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 })).stdout;
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: Buffer };
    if (err.code === "ENOENT") throw new FrameError("ffmpeg is not on PATH (brew install ffmpeg)");
    throw new FrameError(`ffmpeg could not scale ${path}: ${(err.stderr?.toString() ?? err.message).trim().slice(0, 300)}`);
  }
  const data = jpeg.toString("base64");
  if (data.length === 0 || data.length >= ARBITER_IMAGE_MAX) {
    throw new FrameError(`${path} is still too big for the arbiter as a ${ARBITER_JPEG_WIDTH}-wide JPEG (${data.length} base64 characters)`);
  }
  return { frame: { path, media_type: "image/jpeg", data }, sha256 };
}
