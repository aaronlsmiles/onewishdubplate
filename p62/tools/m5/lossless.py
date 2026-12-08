"""Lossless FFV1 clips, so masking is the only thing that touches the pixels."""
import subprocess
from pathlib import Path

import imageio.v3 as iio
import numpy as np

FFMPEG = "/opt/homebrew/bin/ffmpeg"
PIX_FMT = "bgr0"


def write(frames, fps, path):
    n, h, w, _ = frames.shape
    cmd = [FFMPEG, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
           "-r", repr(float(fps)), "-i", "-", "-fflags", "+bitexact", "-flags:v", "+bitexact",
           "-map_metadata", "-1", "-c:v", "ffv1", "-level", "3", "-g", "1", "-pix_fmt", PIX_FMT,
           str(Path(path))]
    subprocess.run(cmd, input=np.ascontiguousarray(frames).tobytes(), check=True)


def read(path):
    return iio.imread(str(path), plugin="pyav")
