"""Finds the window the blue strokes figure enlarges.

    python3 web/scripts/p62-blue-region.py <wish> <seed-run>        e.g. s05 6205

The blue test is the one the study measured with (p62/tools/construction/render.py is_blue, its chroma threshold read from that file). Over every
320x180 window of the 1280x720 frame it keeps those where the Guides clip's last frame still holds at least 60% of the blue its first frame had and the
Scrambled clip's last frame holds 15% or less of its own, then prints the five with the most blue in both first frames.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

repo = Path(__file__).resolve().parents[2]
chroma = int((repo / "p62/tools/construction/render.py").read_text().split("BLUE_MIN_CHROMA =")[1].split()[0])


def is_blue(rgb):
    x = rgb.astype(int)
    return ((x.max(axis=2) - x.min(axis=2)) >= chroma) & (x[..., 2] >= x[..., 0]) & (x[..., 2] >= x[..., 1])


def first(mp4, tmp):
    out = Path(tmp) / (mp4.parent.name + ".png")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-frames:v", "1", str(out)], check=True)
    return np.array(Image.open(out).convert("RGB"))


wish, run = sys.argv[1], sys.argv[2]
clip = lambda arm: repo / "p62/runs/clips" / arm / f"{wish}-seed{run}"
with tempfile.TemporaryDirectory() as tmp:
    masks = [is_blue(first(clip("C").with_suffix(".mp4"), tmp)), is_blue(first(clip("N").with_suffix(".mp4"), tmp))]
masks += [is_blue(np.array(Image.open(f"{clip(a)}-last.png").convert("RGB"))) for a in ("C", "N")]
W, H = 320, 180
found = []
for y in range(0, 720 - H + 1, 20):
    for x in range(0, 1280 - W + 1, 20):
        cf, nf, cl, nl = (int(m[y:y + H, x:x + W].sum()) for m in masks)
        if cl >= 0.6 * cf and nl <= 0.15 * nf:
            found.append((min(cf, nf), x, y, cf, nf, cl, nl))
for row in sorted(found, reverse=True)[:5]:
    print("x=%d y=%d  blue px: C first %d, N first %d, C last %d, N last %d" % row[1:])
