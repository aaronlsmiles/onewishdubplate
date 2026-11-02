import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FrameError, cropGenesis, firstFrame, lastFrame } from "../src/frames.ts";

const CLIP = fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url));
const GENESIS = fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url));
// The StillDrawn public release's panel (MEDIA.md). Outside this repo; the byte test skips without it.
const PANEL = process.env.OWD_GENESIS_PANEL ?? join(homedir(), "projects/stilldrawn/dataset/panels/est-line-2.png");

/** md5 of the decoded pixels (rgb24), so a PNG and a video frame compare by content, not by encoding. */
function pixels(input: string, filter?: string): string {
  const vf = filter ? ["-vf", filter] : [];
  return execFileSync("ffmpeg", ["-v", "error", "-i", input, ...vf, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "md5", "-"], { encoding: "utf8" }).trim();
}

function size(path: string): string {
  return execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path], { encoding: "utf8" }).trim();
}

const tmp = () => mkdtempSync(join(tmpdir(), "owd-frames-"));

describe("the fixture clip", () => {
  it("is 2 s of 128×72 at 24 fps (48 frames) and stays tiny", () => {
    const n = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", CLIP], { encoding: "utf8" }).trim();
    expect(n).toBe("48");
    expect(size(CLIP)).toBe("128,72");
    expect(readFileSync(CLIP).length).toBeLessThan(20_000);
  });
});

describe("lastFrame", () => {
  it("writes the clip's last frame (frame 47 of 48) as a PNG", async () => {
    const out = join(tmp(), "frames/last.png");
    await lastFrame(CLIP, out);
    expect(readFileSync(out).subarray(1, 4).toString()).toBe("PNG");
    expect(pixels(out)).toBe(pixels(CLIP, "select=eq(n\\,47)"));
    expect(pixels(out)).not.toBe(pixels(CLIP, "select=eq(n\\,46)"));
  });

  it("throws FrameError for a file that is not a video, and leaves no stale frame behind", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "x.mp4"), "not a video");
    writeFileSync(join(dir, "x.png"), "a stale frame from an earlier run");
    await expect(lastFrame(join(dir, "x.mp4"), join(dir, "x.png"))).rejects.toBeInstanceOf(FrameError);
    expect(existsSync(join(dir, "x.png"))).toBe(false);
  });

  it("finds the last video frame when the audio runs longer than the video (2 s of video, 2.5 s of audio)", async () => {
    const dir = tmp();
    const clip = join(dir, "av.mp4");
    // Made at test time, not committed: testsrc 128x72 at 24 fps for 2 s, a 2.5 s sine.
    execFileSync("ffmpeg", [
      "-v", "error", "-y",
      "-f", "lavfi", "-i", "testsrc=size=128x72:rate=24:duration=2",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=2.5",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "12", "-c:a", "aac", clip,
    ]);
    const out = join(dir, "last.png");
    await lastFrame(clip, out);
    // Compared PNG to PNG: frame n of the clip, written the same way.
    const frame = (n: number) => {
      const png = join(dir, `f${n}.png`);
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", clip, "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", png]);
      return pixels(png);
    };
    expect(pixels(out)).toBe(frame(47));
    expect(pixels(out)).not.toBe(frame(46));
  });

  it("throws FrameError when the frame path cannot be cleared (a directory is in the way)", async () => {
    const dir = tmp();
    mkdirSync(join(dir, "last.png"));
    await expect(lastFrame(CLIP, join(dir, "last.png"))).rejects.toBeInstanceOf(FrameError);
  });
});

describe("firstFrame", () => {
  it("writes the clip's first frame (the poster)", async () => {
    const out = join(tmp(), "poster.png");
    await firstFrame(CLIP, out);
    expect(pixels(out)).toBe(pixels(CLIP, "select=eq(n\\,0)"));
  });
});

describe("cropGenesis", () => {
  it("centre-crops a 1344×768 image to 1280×720 with no scaling", async () => {
    const dir = tmp();
    const src = join(dir, "src.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1344x768", "-frames:v", "1", src]);
    await cropGenesis(src, join(dir, "out.png"));
    expect(size(join(dir, "out.png"))).toBe("1280,720");
    expect(pixels(join(dir, "out.png"))).toBe(pixels(src, "crop=1280:720:32:24"));
  });

  it.skipIf(!existsSync(PANEL))("reproduces world/frames/genesis.png byte for byte from the StillDrawn panel", async () => {
    const out = join(tmp(), "genesis.png");
    await cropGenesis(PANEL, out);
    const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
    expect(sha(out)).toBe(sha(GENESIS));
    expect(sha(GENESIS)).toBe("f7ee27341e704f48c61e5d3ec570d56992cde585abdd3db9a844d25c587bf753");
  });
});
